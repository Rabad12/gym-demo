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
    // Anything paid for or still being paid needs a living account, or the money has no owner.
    const [membership, booking, payment] = await Promise.all([
      prisma.userMembership.findFirst({ where: { userId: user.id, status: "ACTIVE", endDate: { gt: now } } }),
      prisma.trainerBooking.findFirst({
        where: {
          memberId: user.id,
          sessionEnd: { gt: now },
          OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }],
        },
      }),
      prisma.payment.findFirst({
        where: {
          userId: user.id,
          OR: [
            { status: "UNPAID", expiresAt: { gt: now } },
            { status: "REFUND_NEEDED" },
          ],
        },
      }),
    ]);
    const blocker = membership
      ? "membership yang masih aktif"
      : booking
        ? "sesi trainer yang akan datang"
        : payment?.status === "REFUND_NEEDED"
          ? "refund yang sedang diproses admin"
          : payment
            ? "pembayaran yang belum selesai"
            : null;
    if (blocker) {
      return NextResponse.json(
        { error: `Akun belum bisa dihapus karena masih ada ${blocker}. Batalkan dulu atau hubungi admin.` },
        { status: 409 }
      );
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
