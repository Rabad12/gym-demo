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
 * A booking still waiting for payment is being cancelled. Its open Snap orders are voided at Midtrans
 * first, so a late payment cannot bring the cancelled session back. If the member has just paid, the
 * booking is already confirmed and the caller's status check refuses the cancel.
 */
export async function closeOpenBookingPayments(trainerBookingId: string, now: Date): Promise<void> {
  // Mock mode has no orders at Midtrans; the caller expires the rows in the database.
  if (!getMidtransConfig().serverKey) return;

  const open = await prisma.payment.findMany({
    where: { trainerBookingId, status: "UNPAID", expiresAt: { gt: now } },
    select: { orderId: true },
  });
  for (const { orderId } of open) {
    const synced = await syncPaymentFromGateway(orderId);
    if (!synced) continue; // Midtrans has no such order, so there is nothing to void.
    const after = await prisma.payment.findUnique({ where: { orderId }, select: { status: true } });
    if (after?.status !== "UNPAID") continue; // Paid or expired while we were checking.
    if (!(await cancelMidtransOrder(orderId))) {
      throw new ClientError("Pembayaran sesi ini tidak bisa dibatalkan. Muat ulang halaman.", 409);
    }
  }
}
