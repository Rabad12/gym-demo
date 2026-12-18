import { ClientError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { cancelMidtransOrder, getMidtransConfig } from "./midtrans";
import { syncPaymentFromGateway } from "./sync";

/**
 * Member gives up an open Midtrans order so a cash request can be made. With a server key, the
 * gateway is checked first (money already paid is applied and this returns 409), then the order
 * is voided there, so the old payment page cannot be paid afterwards. Mock mode has no gateway order.
 */
export async function cancelOnlinePayment(userId: string, paymentId: string, now: Date): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, userId, referenceType: "MEMBERSHIP" },
    select: { orderId: true, paymentMethod: true },
  });
  if (!payment || payment.paymentMethod === "CASH") throw new ClientError("Pembayaran tidak ditemukan.", 404);

  if (getMidtransConfig().serverKey) {
    await syncPaymentFromGateway(payment.orderId);
    const voided = await cancelMidtransOrder(payment.orderId);
    if (!voided) throw new ClientError("Pembayaran ini tidak bisa dibatalkan. Muat ulang halaman.", 409);
  }

  const { count } = await prisma.payment.updateMany({
    where: { id: paymentId, userId, status: "UNPAID", expiresAt: { gt: now } },
    data: { status: "EXPIRED" },
  });
  if (count === 0) throw new ClientError("Pembayaran ini sudah tidak aktif. Muat ulang halaman.", 409);
}

/**
 * A booking being cancelled should not stay payable at Midtrans. Best effort: an order the member
 * never opened is unknown to Midtrans and cannot be voided, and that must not block the cancel.
 * Money already paid is applied first, so the cancel then sees a changed status and stops.
 */
export async function voidBookingOrders(trainerBookingId: string): Promise<void> {
  if (!getMidtransConfig().serverKey) return;
  const open = await prisma.payment.findMany({
    where: { trainerBookingId, status: "UNPAID" },
    select: { orderId: true },
  });
  for (const { orderId } of open) {
    try {
      await syncPaymentFromGateway(orderId);
      await cancelMidtransOrder(orderId);
    } catch (err) {
      console.error(`[cancel] gagal menutup order ${orderId}:`, err);
    }
  }
}
