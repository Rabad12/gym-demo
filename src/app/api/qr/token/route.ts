import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { isMembershipCurrentlyActive } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { signAttendanceQrToken } from "@/lib/qr";
import { issueManualCode } from "@/lib/qr-code";
import { findTodayCheckIn } from "@/lib/attendance";

export async function GET(req: Request) {
  try {
    const user = await requireUser();

    // Already checked in today: no new QR until tomorrow (WIB).
    const todayCheckIn = await findTodayCheckIn(user.id);
    if (todayCheckIn) {
      return NextResponse.json({
        checkedInAt: todayCheckIn.checkInTime.toISOString(),
      });
    }
    // ?status = cheap poll from the QR card, no token signed.
    if (new URL(req.url).searchParams.has("status")) {
      return NextResponse.json({ checkedInAt: null });
    }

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
      code: issueManualCode(token, ttlSeconds),
      expiresAt: expiresAt.toISOString(),
      ttlSeconds,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
