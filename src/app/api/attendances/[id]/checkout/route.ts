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

    // Conditional write: only the first click stamps the time, a second click cannot move it.
    await prisma.attendance.updateMany({
      where: { id, status: "GRANTED", checkOutTime: null },
      data: { checkOutTime: new Date() },
    });
    const attendance = await prisma.attendance.findUnique({ where: { id } });
    if (!attendance) {
      return NextResponse.json(
        { error: "Data absensi tidak ditemukan." },
        { status: 404 }
      );
    }
    if (attendance.status !== "GRANTED") {
      return NextResponse.json(
        { error: "Hanya absensi GRANTED yang dapat check-out." },
        { status: 400 }
      );
    }

    return NextResponse.json({ attendance });
  } catch (err) {
    return handleApiError(err);
  }
}
