import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST() {
  try {
    const admin = await requireRole([Role.ADMIN]);
    await prisma.user.update({
      where: { id: admin.id },
      data: { notificationsSeenAt: new Date() },
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
