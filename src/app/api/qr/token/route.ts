import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { isMembershipCurrentlyActive } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { signAttendanceQrToken } from "@/lib/qr";

export async function GET() {
  try {
    const user = await requireUser();

    // QR absensi hanya untuk member dengan membership aktif.
    const membership = await prisma.userMembership.findFirst({
      where: { userId: user.id, status: "ACTIVE" },
      orderBy: { endDate: "desc" },
    });

    if (!membership || !isMembershipCurrentlyActive(membership)) {
      return NextResponse.json(
        { error: "Membership aktif diperlukan untuk membuka kartu QR absensi." },
        { status: 403 }
      );
    }

    const { token, expiresAt, ttlSeconds } = await signAttendanceQrToken({
      userId: user.id,
    });

    return NextResponse.json({
      token,
      expiresAt: expiresAt.toISOString(),
      ttlSeconds,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
