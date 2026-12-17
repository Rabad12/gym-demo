import type { Prisma } from "@prisma/client";

export const RECENT_PAID_MS = 15 * 60_000;

// Bookings whose payment the dashboard keeps checking, whatever page of the list is open.
export function watchedBookingWhere(memberId: string, now: Date): Prisma.TrainerBookingWhereInput {
  return {
    memberId,
    OR: [
      { status: "PENDING_PAYMENT" },
      { payments: { some: { status: "PAID", paidAt: { gte: new Date(now.getTime() - RECENT_PAID_MS) } } } },
    ],
  };
}

// Latest payment of each membership or booking that turned PAID recently. The member may
// have paid on Midtrans' page and come back after the webhook ran, so the dashboard would
// no longer see the order as open.
export function recentlyPaidOrderIds(
  payments: Array<{ orderId: string; status: string; paidAt: Date | null } | undefined>,
  now: Date
): string[] {
  return payments.flatMap((p) =>
    p && p.status === "PAID" && p.paidAt && now.getTime() - p.paidAt.getTime() <= RECENT_PAID_MS
      ? [p.orderId]
      : []
  );
}

// Checks each open order once, in order, and stops at the first one that is paid.
// A failed check (null) keeps the order on the list, so a short network blip does not end the watch.
// EXPIRED, FAILED and REFUND_NEEDED drop the order: waiting longer will not change them.
export async function checkOpenOrders(
  orderIds: string[],
  fetchStatus: (orderId: string) => Promise<string | null>
): Promise<{ paidOrderId: string | null; open: string[] }> {
  const open: string[] = [];
  for (const orderId of orderIds) {
    const status = await fetchStatus(orderId);
    if (status === "PAID") return { paidOrderId: orderId, open: [] };
    if (status === null || status === "UNPAID") open.push(orderId);
  }
  return { paidOrderId: null, open };
}
