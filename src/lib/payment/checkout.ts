import type { User } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { createMidtransCheckout } from "./midtrans";

// Nomor order unik, dipakai sebagai order_id di Midtrans.
export function newOrderId(prefix: "MEM" | "TRB"): string {
  return `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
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
    throw gatewayError;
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
