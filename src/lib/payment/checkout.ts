import type { MembershipPlan, Payment, Prisma, User } from "@prisma/client";
import { ClientError } from "@/lib/errors";
import { PAYMENT_WINDOW_MINUTES } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { createMidtransCheckout } from "./midtrans";

// Nomor order unik, dipakai sebagai order_id di Midtrans.
export function newOrderId(prefix: "MEM" | "TRB"): string {
  return `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
}

// Order tanpa halaman bayar yang baru dibuat dianggap masih disiapkan oleh request lain.
const PREPARING_WINDOW_MS = 30_000;

export type OrderReference =
  | { referenceType: "MEMBERSHIP"; userMembershipId: string }
  | { referenceType: "TRAINER_BOOKING"; trainerBookingId: string };

// A member still waiting to pay for this plan keeps that membership; a new click reuses it.
export async function pendingMembershipFor(tx: Prisma.TransactionClient, userId: string, plan: MembershipPlan) {
  // Lock the member first, so two clicks at once run one after the other.
  await tx.user.update({ where: { id: userId }, data: { updatedAt: new Date() } });
  return (
    (await tx.userMembership.findFirst({
      where: { userId, planId: plan.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    })) ??
    (await tx.userMembership.create({
      data: {
        userId,
        planId: plan.id,
        snapshotPrice: plan.price,
        snapshotDurationDays: plan.durationDays,
        status: "PENDING",
      },
    }))
  );
}

// Membuka order yang masih terbuka untuk satu membership/booking, atau membuat order baru.
// Member dikunci dulu: dua klik bersamaan jalan satu per satu, dan klik kedua melihat hasil klik pertama.
export async function openPaymentFor(
  tx: Prisma.TransactionClient,
  opts: { userId: string; amount: number; reference: OrderReference }
): Promise<{ payment: Payment; reused: boolean }> {
  const { reference } = opts;
  const link =
    reference.referenceType === "MEMBERSHIP"
      ? { userMembershipId: reference.userMembershipId }
      : { trainerBookingId: reference.trainerBookingId };

  await tx.user.update({ where: { id: opts.userId }, data: { updatedAt: new Date() } });

  const now = new Date();
  const open = await tx.payment.findFirst({
    where: { userId: opts.userId, status: "UNPAID", expiresAt: { gt: now }, ...link },
    orderBy: { createdAt: "desc" },
  });
  if (open?.paymentMethod === "CASH") {
    throw new ClientError("Ada permintaan bayar tunai yang sedang berjalan. Batalkan dulu atau tunggu admin.", 409);
  }
  // An order whose payment page is still open is reused, so the member can never pay twice.
  if (open?.checkoutUrl) return { payment: open, reused: true };
  if (open && now.getTime() - open.createdAt.getTime() < PREPARING_WINDOW_MS) {
    throw new ClientError("Pembayaran sedang disiapkan. Coba lagi beberapa detik.", 409);
  }

  // Disimpan sebelum halaman bayar dibuka, supaya setiap pembayaran yang masuk punya baris.
  const payment = await tx.payment.create({
    data: {
      userId: opts.userId,
      referenceType: reference.referenceType,
      ...link,
      // Midtrans only takes whole rupiah; storing the same number keeps the webhook amount check honest.
      amount: Math.round(opts.amount),
      orderId: newOrderId(reference.referenceType === "MEMBERSHIP" ? "MEM" : "TRB"),
      idempotencyKey: crypto.randomUUID(),
      status: "UNPAID",
      expiresAt: new Date(now.getTime() + PAYMENT_WINDOW_MINUTES * 60 * 1000),
    },
  });
  return { payment, reused: false };
}

// Buka halaman bayar Midtrans untuk payment yang sudah tersimpan.
// Jika gateway gagal, onFailed dijalankan (rollback) lalu error dilempar ulang.
export async function openCheckout(opts: {
  paymentId: string;
  orderId: string;
  amount: number;
  itemName: string;
  user: User;
  onFailed: () => Promise<unknown>;
}) {
  let checkout;
  try {
    checkout = await createMidtransCheckout({
      orderId: opts.orderId,
      amount: opts.amount,
      itemName: opts.itemName,
      customer: {
        fullName: opts.user.fullName,
        email: opts.user.email,
        phoneNumber: opts.user.phoneNumber,
      },
    });
  } catch (gatewayError) {
    await opts.onFailed();
    if (gatewayError instanceof ClientError) throw gatewayError;
    // Timeouts and network errors look the same to the member as a Midtrans error.
    console.error("[checkout] gateway error", gatewayError);
    throw new ClientError("Gateway pembayaran sedang bermasalah. Silakan coba lagi.", 502);
  }

  // Disimpan supaya "bayar ulang" membuka halaman yang sama, bukan order baru.
  if (checkout.redirectUrl) {
    await prisma.payment.update({
      where: { id: opts.paymentId },
      data: { checkoutUrl: checkout.redirectUrl },
    });
  }
  return checkout;
}

/** What the browser needs from a payment. The full row carries gateway payloads and keys. */
export function publicPayment(payment: Payment) {
  return {
    id: payment.id,
    orderId: payment.orderId,
    amount: Number(payment.amount),
    status: payment.status,
    expiresAt: payment.expiresAt,
  };
}
