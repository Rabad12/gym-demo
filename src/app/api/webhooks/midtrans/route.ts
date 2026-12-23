import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { syncPaymentFromGateway } from "@/lib/payment/sync";
import { DONE_PAYMENT_STATUSES } from "@/lib/payment/types";
import { prisma } from "@/lib/prisma";
import { rateLimited } from "@/lib/rate-limit";

// Only the order id is read from the notification: anyone can POST here,
// so the status itself comes from Midtrans' API (no signature to verify).
const midtransWebhookSchema = z.object({
  order_id: z.string().min(1).max(100),
});

export async function POST(req: Request) {
  try {
    const { order_id } = midtransWebhookSchema.parse(await req.json());

    // Anyone can send any order_id, so only orders we created are worth a call to Midtrans.
    // Unknown ones get 200, the same as the payment processor, so Midtrans stops retrying.
    const known = await prisma.payment.findUnique({
      where: { orderId: order_id },
      select: { id: true, status: true },
    });
    if (!known) {
      return NextResponse.json({ handled: false, alreadyProcessed: false, paymentId: "", status: "" });
    }
    // A paid order can still be refunded or charged back, so PAID goes on to Midtrans.
    if (known.status !== "PAID" && DONE_PAYMENT_STATUSES.includes(known.status as (typeof DONE_PAYMENT_STATUSES)[number])) {
      return NextResponse.json({ handled: true, alreadyProcessed: true, paymentId: known.id, status: known.status });
    }
    if (rateLimited(`webhook:${order_id}`, 10, 60_000)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const result = await syncPaymentFromGateway(order_id);
    if (!result) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan di Midtrans." },
        { status: 404 }
      );
    }

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
