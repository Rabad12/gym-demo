import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret) {
      const authHeader = req.headers.get("authorization");
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const now = new Date();

    const [expiredMemberships, releasedBookings, expiredPayments] =
      await prisma.$transaction([
        prisma.userMembership.updateMany({
          where: {
            status: "ACTIVE",
            endDate: { lt: now },
          },
          data: { status: "EXPIRED" },
        }),
        prisma.trainerBooking.updateMany({
          where: {
            status: "PENDING_PAYMENT",
            holdExpiresAt: { lt: now },
          },
          data: { status: "CANCELLED" },
        }),
        prisma.payment.updateMany({
          where: {
            status: "UNPAID",
            expiresAt: { lt: now },
          },
          data: { status: "EXPIRED" },
        }),
      ]);

    return NextResponse.json({
      ok: true,
      executedAt: now.toISOString(),
      expiredMemberships: expiredMemberships.count,
      releasedBookings: releasedBookings.count,
      expiredPayments: expiredPayments.count,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
