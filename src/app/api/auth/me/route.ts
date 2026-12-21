import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { deletedEmail, removeSupabaseLogin } from "@/lib/account";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const updateProfileSchema = z.object({
  fullName: z.string().min(2, "Nama minimal 2 karakter").max(100),
  phoneNumber: z.string().max(30).optional().nullable(),
});

export async function GET() {
  try {
    const user = await requireUser();
    return NextResponse.json({ user });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireUser();
    const data = updateProfileSchema.parse(await req.json());

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        fullName: data.fullName.trim(),
        phoneNumber: data.phoneNumber?.trim() || null,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE() {
  try {
    const user = await requireUser();
    const now = new Date();
    // Money and sessions still in progress must be settled first; the account itself stays as the audit trail.
    const [activeMemberships, upcomingSessions, openPayments] = await Promise.all([
      prisma.userMembership.count({ where: { userId: user.id, status: "ACTIVE", endDate: { gt: now } } }),
      prisma.trainerBooking.count({
        where: {
          memberId: user.id,
          sessionEnd: { gte: now },
          OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }],
        },
      }),
      prisma.payment.count({ where: { userId: user.id, status: "UNPAID", expiresAt: { gt: now } } }),
    ]);
    if (activeMemberships > 0) {
      return NextResponse.json({ error: "Akun tidak bisa dihapus selama membership masih aktif. Hubungi admin." }, { status: 409 });
    }
    if (upcomingSessions > 0) {
      return NextResponse.json({ error: "Akun tidak bisa dihapus selama masih ada sesi trainer yang akan datang." }, { status: 409 });
    }
    if (openPayments > 0) {
      return NextResponse.json({ error: "Akun tidak bisa dihapus selama ada pembayaran yang belum selesai." }, { status: 409 });
    }

    await removeSupabaseLogin(user.id);
    // Soft delete preserves financial & attendance audit logs (PRD Epic 2 FR-2.4)
    await prisma.user.update({
      where: { id: user.id },
      data: { deletedAt: new Date(), email: deletedEmail(user.id) },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
