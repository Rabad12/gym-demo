import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { PAYMENT_WINDOW_MINUTES } from "@/lib/env";
import { prisma } from "@/lib/prisma";

// Membership PENDING yang checkout-nya lebih dari 15 menit tidak akan dibayar lagi (Midtrans sudah expire).
const PENDING_CHECKOUT_MS = PAYMENT_WINDOW_MINUTES * 60 * 1000;

export async function GET(req: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    // In production the endpoint must never be open: no secret configured means no cron.
    if (!cronSecret && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: "Cron tidak dikonfigurasi." }, { status: 500 });
    }
    if (cronSecret && req.headers.get("authorization") !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = new Date();

    const [expiredMemberships, releasedBookings, expiredPayments, abandonedCheckouts] =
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
        prisma.userMembership.updateMany({
          where: {
            status: "PENDING",
            createdAt: { lt: new Date(now.getTime() - PENDING_CHECKOUT_MS) },
            // The membership can be older than its cash request, which is still waiting at the desk.
            payments: { none: { paymentMethod: "CASH", status: "UNPAID", expiresAt: { gt: now } } },
          },
          data: { status: "CANCELLED" },
        }),
      ]);

    return NextResponse.json({
      ok: true,
      executedAt: now.toISOString(),
      expiredMemberships: expiredMemberships.count,
      releasedBookings: releasedBookings.count,
      expiredPayments: expiredPayments.count,
      abandonedCheckouts: abandonedCheckouts.count,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
