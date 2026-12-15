import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import {
  fetchMidtransStatus,
  mapMidtransTransactionStatus,
} from "@/lib/payment/midtrans";
import { processPaymentWebhook } from "@/lib/payment/webhook";

// Only the order id is read from the notification: anyone can POST here,
// so the status itself comes from Midtrans' API (no signature to verify).
const midtransWebhookSchema = z.object({
  order_id: z.string().min(1).max(100),
});

export async function POST(req: Request) {
  try {
    const { order_id } = midtransWebhookSchema.parse(await req.json());

    const status = await fetchMidtransStatus(order_id);
    if (!status) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan di Midtrans." },
        { status: 404 }
      );
    }

    const mappedStatus = mapMidtransTransactionStatus(
      status.transaction_status,
      status.fraud_status
    );

    const result = await processPaymentWebhook({
      orderId: status.order_id,
      gatewayTransactionId: status.transaction_id ?? null,
      paymentMethod: status.payment_type ?? null,
      mappedStatus,
      grossAmount: Number(status.gross_amount),
      // Midtrans sends "YYYY-MM-DD HH:mm:ss" in WIB with no zone.
      paidAt: status.settlement_time
        ? new Date(`${status.settlement_time.replace(" ", "T")}+07:00`)
        : mappedStatus === "PAID"
          ? new Date()
          : null,
      rawPayload: status,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
