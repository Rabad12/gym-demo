import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import {
  mapMidtransTransactionStatus,
  verifyMidtransSignature,
} from "@/lib/payment/midtrans";
import { processPaymentWebhook } from "@/lib/payment/webhook";

const midtransWebhookSchema = z.object({
  order_id: z.string().min(1),
  status_code: z.string().min(1),
  gross_amount: z.string().min(1),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  fraud_status: z.string().optional().nullable(),
  transaction_id: z.string().optional().nullable(),
  payment_type: z.string().optional().nullable(),
  settlement_time: z.string().optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const rawBody = await req.json();
    const payload = midtransWebhookSchema.parse(rawBody);

    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    if (!serverKey) {
      return NextResponse.json(
        { error: "MIDTRANS_SERVER_KEY belum dikonfigurasi." },
        { status: 500 }
      );
    }

    const isValid = verifyMidtransSignature({
      orderId: payload.order_id,
      statusCode: payload.status_code,
      grossAmount: payload.gross_amount,
      signatureKey: payload.signature_key,
      serverKey,
    });

    if (!isValid) {
      return NextResponse.json(
        { error: "Signature webhook Midtrans tidak valid." },
        { status: 401 }
      );
    }

    const mappedStatus = mapMidtransTransactionStatus(
      payload.transaction_status,
      payload.fraud_status
    );

    const result = await processPaymentWebhook({
      orderId: payload.order_id,
      gatewayTransactionId: payload.transaction_id ?? null,
      paymentMethod: payload.payment_type ?? null,
      mappedStatus,
      // Midtrans sends "YYYY-MM-DD HH:mm:ss" in WIB with no zone.
      paidAt: payload.settlement_time
        ? new Date(`${payload.settlement_time.replace(" ", "T")}+07:00`)
        : mappedStatus === "PAID"
          ? new Date()
          : null,
      rawPayload: rawBody,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
