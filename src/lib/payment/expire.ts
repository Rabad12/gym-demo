import { PAYMENT_WINDOW_MINUTES } from "@/lib/env";
import { prisma } from "@/lib/prisma";

/**
 * Cancels bookings and memberships that were not paid in time. The daily cron runs it for everyone;
 * the dashboard runs it for the member who opens it, so they do not wait for the cron.
 * A payment that still arrives later is handled by the payment processor (revived or refunded).
 */
export async function expireUnpaidOrders(now: Date, userId?: string) {
  const [releasedBookings, abandonedCheckouts, expiredPayments] = await Promise.all([
    prisma.trainerBooking.updateMany({
      where: { memberId: userId, status: "PENDING_PAYMENT", holdExpiresAt: { lte: now } },
      data: { status: "CANCELLED" },
    }),
    prisma.userMembership.updateMany({
      where: {
        userId,
        status: "PENDING",
        createdAt: { lte: new Date(now.getTime() - PAYMENT_WINDOW_MINUTES * 60 * 1000) },
        // The membership can be older than its latest payment ("Bayar Ulang" or a cash request at the desk).
        payments: { none: { status: "UNPAID", expiresAt: { gt: now } } },
      },
      data: { status: "CANCELLED" },
    }),
    prisma.payment.updateMany({
      where: { userId, status: "UNPAID", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    }),
  ]);
  return {
    releasedBookings: releasedBookings.count,
    abandonedCheckouts: abandonedCheckouts.count,
    expiredPayments: expiredPayments.count,
  };
}
