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
