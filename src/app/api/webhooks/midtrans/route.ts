import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { syncPaymentFromGateway } from "@/lib/payment/sync";

// Only the order id is read from the notification: anyone can POST here,
// so the status itself comes from Midtrans' API (no signature to verify).
const midtransWebhookSchema = z.object({
  order_id: z.string().min(1).max(100),
});

export async function POST(req: Request) {
  try {
    const { order_id } = midtransWebhookSchema.parse(await req.json());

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
