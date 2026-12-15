import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAdminNotifications } from "@/lib/admin-notifications";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    const admin = await requireRole([Role.ADMIN]);
    const { notificationsSeenAt } = await prisma.user.findUniqueOrThrow({
      where: { id: admin.id },
      select: { notificationsSeenAt: true },
    });
    return NextResponse.json(await getAdminNotifications(notificationsSeenAt));
  } catch (err) {
    return handleApiError(err);
  }
}
