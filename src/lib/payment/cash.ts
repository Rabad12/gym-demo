import type { Payment, Prisma } from "@prisma/client";
import { CASH_REQUEST_MINUTES } from "@/lib/env";
import { ClientError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { formatJakartaTime } from "@/lib/timezone";
import { orderCode } from "@/lib/utils";
import { newOrderId } from "./checkout";
import { processPaymentWebhook } from "./webhook";

/** One open cash request per pending membership. Asking again returns the same request. */
export async function requestCash(
  tx: Prisma.TransactionClient,
  opts: { userId: string; userMembershipId: string; now: Date }
): Promise<Payment> {
  const { userId, userMembershipId, now } = opts;
  // Same lock as the online checkout, so a cash and an online order cannot both be opened.
  await tx.user.update({ where: { id: userId }, data: { updatedAt: now } });

  const membership = await tx.userMembership.findFirst({
    where: { id: userMembershipId, userId, status: "PENDING" },
  });
  if (!membership) throw new ClientError("Membership tidak ditemukan.", 404);

  const open = await tx.payment.findFirst({
    where: { userMembershipId, status: "UNPAID", expiresAt: { gt: now } },
    orderBy: { createdAt: "desc" },
  });
  if (open?.paymentMethod === "CASH") return open;
  if (open?.expiresAt) {
    throw new ClientError(
      `Pembayaran online masih terbuka sampai ${formatJakartaTime(open.expiresAt)} WIB. Selesaikan dulu atau tunggu sampai habis.`,
      409
    );
  }

  return tx.payment.create({
    data: {
      userId,
      referenceType: "MEMBERSHIP",
      userMembershipId,
      amount: membership.snapshotPrice,
      orderId: newOrderId("MEM"),
      idempotencyKey: crypto.randomUUID(),
      status: "UNPAID",
      paymentMethod: "CASH",
      expiresAt: new Date(now.getTime() + CASH_REQUEST_MINUTES * 60_000),
    },
  });
}

/** The membership stays pending, so the member can still pay online. */
export async function cancelCashRequest(userId: string, paymentId: string): Promise<void> {
  const { count } = await prisma.payment.updateMany({
    where: { id: paymentId, userId, paymentMethod: "CASH", status: "UNPAID" },
    data: { status: "EXPIRED" },
  });
  if (count === 0) throw new ClientError("Permintaan tidak ditemukan.", 404);
}

/** Admin received the money. Activation goes through the same code as an online payment. */
export async function confirmCash(opts: { paymentId: string; adminId: string; now: Date }): Promise<string> {
  const { now } = opts;
  const payment = await prisma.payment.findUnique({
    where: { id: opts.paymentId },
    include: { userMembership: true, user: { select: { deletedAt: true } } },
  });
  if (!payment) throw new ClientError("Permintaan tidak ditemukan.", 404);
  if (payment.userId === opts.adminId) {
    throw new ClientError("Permintaan tunai milikmu sendiri harus diterima admin lain.", 403);
  }
  if (payment.user.deletedAt) throw new ClientError("Akun member ini sudah dihapus. Jangan terima uangnya.", 409);
  if (payment.paymentMethod !== "CASH" || payment.status !== "UNPAID") {
    throw new ClientError("Permintaan tunai ini sudah tidak aktif.", 409);
  }
  if (!payment.expiresAt || payment.expiresAt <= now) {
    throw new ClientError(`Permintaan tunai sudah lewat ${CASH_REQUEST_MINUTES} menit. Minta member mengajukan lagi.`, 409);
  }
  if (payment.userMembership?.status !== "PENDING") {
    throw new ClientError("Membership sudah aktif atau dibatalkan. Jangan terima uangnya.", 409);
  }

  const result = await processPaymentWebhook(
    {
      orderId: payment.orderId,
      gatewayTransactionId: null,
      paymentMethod: "CASH",
      mappedStatus: "PAID",
      grossAmount: Number(payment.amount),
      paidAt: now,
      rawPayload: { source: "cash", confirmedBy: opts.adminId, confirmedAt: now.toISOString() },
    },
    { requireUnpaid: true }
  );
  if (result.alreadyProcessed) throw new ClientError("Permintaan ini sudah diproses.", 409);
  if (result.status === "REFUND_NEEDED") {
    throw new ClientError("Membership sudah aktif lewat pembayaran lain. Cek daftar refund.", 409);
  }
  return result.status;
}

export async function rejectCash(paymentId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.payment.updateMany({
      where: { id: paymentId, paymentMethod: "CASH", status: "UNPAID" },
      data: { status: "EXPIRED" },
    });
    if (count === 0) throw new ClientError("Permintaan tunai ini sudah tidak aktif.", 409);
    await tx.userMembership.updateMany({
      where: { status: "PENDING", payments: { some: { id: paymentId } } },
      data: { status: "CANCELLED" },
    });
  });
}

/** Filtered by deadline here too: the cron that expires old requests only runs once a day. */
export function listOpenCashRequests(now: Date) {
  return prisma.payment.findMany({
    where: {
      paymentMethod: "CASH",
      status: "UNPAID",
      expiresAt: { gt: now },
      userMembership: { status: "PENDING" },
      user: { deletedAt: null },
    },
    select: {
      id: true,
      orderId: true,
      amount: true,
      createdAt: true,
      expiresAt: true,
      user: { select: { fullName: true } },
      userMembership: { select: { plan: { select: { name: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
}

/** Props for CashPaymentsPanel. The admin home and the cash tab share this shape. */
export function cashRequestRows(rows: Awaited<ReturnType<typeof listOpenCashRequests>>) {
  return rows.map((p) => ({
    paymentId: p.id,
    code: orderCode(p.orderId),
    memberName: p.user.fullName,
    planName: p.userMembership?.plan.name ?? "Membership",
    amount: Number(p.amount),
    requestedAt: p.createdAt.toISOString(),
    expiresAt: p.expiresAt!.toISOString(),
  }));
}
