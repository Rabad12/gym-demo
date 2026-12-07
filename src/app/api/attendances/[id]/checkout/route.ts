import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PATCH(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole([Role.ADMIN]);
    const { id } = await context.params;

    const existing = await prisma.attendance.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Data absensi tidak ditemukan." },
        { status: 404 }
      );
    }
    if (existing.status !== "GRANTED") {
      return NextResponse.json(
        { error: "Hanya absensi GRANTED yang dapat check-out." },
        { status: 400 }
      );
    }

    const attendance = await prisma.attendance.update({
      where: { id },
      data: { checkOutTime: existing.checkOutTime ?? new Date() },
    });

    return NextResponse.json({ attendance });
  } catch (err) {
    return handleApiError(err);
  }
}
