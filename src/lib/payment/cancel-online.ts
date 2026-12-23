import { ClientError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { cancelMidtransOrder, getMidtransConfig } from "./midtrans";
import { syncPaymentFromGateway } from "./sync";

/**
 * Member cancels a membership checkout. Open Midtrans orders are checked and voided there first
 * (money already paid is applied and this returns 409). Both the payment and the pending membership
 * are closed together so the cancelled order no longer stays PENDING. Mock mode has no gateway order.
 */
export async function cancelOnlinePayment(userId: string, paymentId: string, now: Date): Promise<void> {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, userId, referenceType: "MEMBERSHIP" },
    select: { orderId: true, paymentMethod: true, status: true, expiresAt: true, userMembershipId: true },
  });
  if (!payment || payment.paymentMethod === "CASH") throw new ClientError("Pembayaran tidak ditemukan.", 404);

  const isStillOpen = payment.status === "UNPAID" && payment.expiresAt !== null && payment.expiresAt > now;
  // UNPAID but past its window counts as closed: the row only turns EXPIRED at the next clean-up.
  const alreadyClosed = !isStillOpen && ["UNPAID", "EXPIRED", "FAILED"].includes(payment.status);
  if (!isStillOpen && !alreadyClosed) {
    throw new ClientError("Pembayaran ini sudah tidak aktif. Muat ulang halaman.", 409);
  }

  if (isStillOpen && getMidtransConfig().serverKey) {
    const synced = await syncPaymentFromGateway(payment.orderId);
    // Snap closed before a method was chosen: Midtrans never got the order, so there is nothing to void.
    if (synced?.status === "UNPAID") {
      const voided = await cancelMidtransOrder(payment.orderId);
      if (!voided) throw new ClientError("Pembayaran ini tidak bisa dibatalkan. Muat ulang halaman.", 409);
    }
  }

  await prisma.$transaction(async (tx) => {
    if (isStillOpen) {
      const { count } = await tx.payment.updateMany({
        where: { id: paymentId, userId, status: "UNPAID", expiresAt: { gt: now } },
        data: { status: "EXPIRED" },
      });
      if (count === 0) throw new ClientError("Pembayaran ini sudah tidak aktif. Muat ulang halaman.", 409);
    }
    if (payment.userMembershipId) {
      const { count } = await tx.userMembership.updateMany({
        where: {
          id: payment.userMembershipId,
          userId,
          status: "PENDING",
          payments: { none: { status: "UNPAID", expiresAt: { gt: now } } },
        },
        data: { status: "CANCELLED" },
      });
      if (alreadyClosed && count === 0) {
        throw new ClientError("Pesanan ini sudah tidak aktif. Muat ulang halaman.", 409);
      }
    }
  });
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
