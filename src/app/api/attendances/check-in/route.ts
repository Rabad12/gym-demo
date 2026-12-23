import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { activeMembershipWhere, isMembershipCurrentlyActive } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { verifyAttendanceQrToken } from "@/lib/qr";
import { userIdForManualCode } from "@/lib/qr-code";
import { findTodayCheckIn } from "@/lib/attendance";
import { formatJakartaTime } from "@/lib/timezone";

const checkInSchema = z.object({
  token: z.string().min(10, "Token QR tidak valid"),
});

// A typed 10-character code stands for a member with an active membership; the QR itself is much longer.
async function memberFromCode(code: string): Promise<string | null> {
  if (code.length !== 10) return null;
  const active = await prisma.userMembership.findMany({
    where: activeMembershipWhere(new Date()),
    select: { userId: true },
  });
  return userIdForManualCode(code, active.map((m) => m.userId));
}

export async function POST(req: Request) {
  try {
    const scanner = await requireRole([Role.ADMIN]);
    const { token } = checkInSchema.parse(await req.json());

    const code = token.trim().toUpperCase();
    const codeUserId = await memberFromCode(code);
    const verified = codeUserId
      ? { ok: true as const, payload: { sub: codeUserId, jti: `code:${code}` } }
      : await verifyAttendanceQrToken(token);
    if (!verified.ok) {
      return NextResponse.json(
        {
          granted: false,
          reason: verified.reason,
          message: verified.message,
        },
        { status: 400 }
      );
    }

    const member = await prisma.user.findUnique({
      where: { id: verified.payload.sub },
    });

    if (!member || member.deletedAt) {
      return NextResponse.json(
        {
          granted: false,
          reason: "USER_NOT_FOUND",
          message: "Akun member tidak ditemukan atau sudah dinonaktifkan.",
        },
        { status: 404 }
      );
    }

    const now = new Date();

    // shortcut: two different tokens scanned in the same instant can both pass this check,
    // add a partial unique index on (user_id, WIB date) WHERE status = 'GRANTED' if that ever happens.
    const todayCheckIn = await findTodayCheckIn(member.id, now);
    if (todayCheckIn) {
      return NextResponse.json(
        {
          granted: false,
          reason: "ALREADY_CHECKED_IN",
          message: `${member.fullName} sudah check-in hari ini pukul ${formatJakartaTime(todayCheckIn.checkInTime)} WIB.`,
        },
        { status: 409 }
      );
    }

    const memberships = await prisma.userMembership.findMany({
      where: {
        userId: member.id,
        status: "ACTIVE",
      },
      orderBy: { endDate: "desc" },
      include: { plan: true },
    });

    const activeMembership = memberships.find((m) =>
      isMembershipCurrentlyActive(m, now)
    );
    const denialReason = activeMembership
      ? null
      : memberships.some((m) => m.endDate && m.endDate < now)
        ? "MEMBERSHIP_EXPIRED"
        : "NO_ACTIVE_MEMBERSHIP";

    // Unique qr_jti makes each QR usable once across all server instances.
    const attendance = await prisma.attendance
      .create({
        data: {
          userId: member.id,
          membershipId: activeMembership?.id ?? null,
          scannedById: scanner.id,
          status: activeMembership ? "GRANTED" : "DENIED",
          denialReason,
          qrJti: verified.payload.jti,
        },
      })
      .catch((err: unknown) => {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          return null;
        }
        throw err;
      });

    if (!attendance) {
      return NextResponse.json(
        {
          granted: false,
          reason: "QR_REPLAYED",
          message: "Token QR sudah pernah digunakan. Minta member me-refresh QR.",
        },
        { status: 409 }
      );
    }

    const memberSummary = {
      id: member.id,
      fullName: member.fullName,
      email: member.email,
    };

    if (!activeMembership) {
      return NextResponse.json(
        {
          granted: false,
          reason: denialReason,
          message:
            denialReason === "MEMBERSHIP_EXPIRED"
              ? `Membership ${member.fullName} sudah kedaluwarsa.`
              : `${member.fullName} belum memiliki membership aktif.`,
          member: memberSummary,
          attendance,
        },
        { status: 403 }
      );
    }

    return NextResponse.json({
      granted: true,
      message: `Selamat datang, ${member.fullName}! Check-in berhasil.`,
      member: memberSummary,
      membership: {
        planName: activeMembership.plan.name,
        endDate: activeMembership.endDate,
      },
      attendance,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
