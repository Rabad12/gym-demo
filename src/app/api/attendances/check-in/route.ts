import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { isMembershipCurrentlyActive } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { verifyAttendanceQrToken } from "@/lib/qr";

const checkInSchema = z.object({
  token: z.string().min(10, "Token QR tidak valid"),
});

export async function POST(req: Request) {
  try {
    const scanner = await requireRole([Role.ADMIN]);
    const { token } = checkInSchema.parse(await req.json());

    const verified = await verifyAttendanceQrToken(token);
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

    if (!activeMembership) {
      const hasExpiredBefore = memberships.some(
        (m) => m.endDate && m.endDate < now
      );
      const denialReason = hasExpiredBefore
        ? "MEMBERSHIP_EXPIRED"
        : "NO_ACTIVE_MEMBERSHIP";

      const attendance = await prisma.attendance.create({
        data: {
          userId: member.id,
          scannedById: scanner.id,
          status: "DENIED",
          denialReason,
        },
      });

      return NextResponse.json(
        {
          granted: false,
          reason: denialReason,
          message:
            denialReason === "MEMBERSHIP_EXPIRED"
              ? `Membership ${member.fullName} sudah kedaluwarsa.`
              : `${member.fullName} belum memiliki membership aktif.`,
          member: {
            id: member.id,
            fullName: member.fullName,
            email: member.email,
          },
          attendance,
        },
        { status: 403 }
      );
    }

    const attendance = await prisma.attendance.create({
      data: {
        userId: member.id,
        membershipId: activeMembership.id,
        scannedById: scanner.id,
        status: "GRANTED",
      },
    });

    return NextResponse.json({
      granted: true,
      message: `Selamat datang, ${member.fullName}! Check-in berhasil.`,
      member: {
        id: member.id,
        fullName: member.fullName,
        email: member.email,
      },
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
