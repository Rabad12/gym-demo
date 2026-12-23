import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { PAYMENT_SIMULATION } from "@/lib/env";
import { processPaymentWebhook } from "@/lib/payment/webhook";
import { prisma } from "@/lib/prisma";

const simulateSchema = z.object({
  orderId: z.string().min(1),
  status: z.enum(["PAID", "FAILED", "EXPIRED"]).default("PAID"),
});

/**
 * Development-only helper to simulate Midtrans webhook settlement locally
 * when MIDTRANS_SERVER_KEY sandbox keys are not configured.
 */
export async function POST(req: Request) {
  if (!PAYMENT_SIMULATION) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }

  try {
    const user = await requireUser();
    const { orderId, status } = simulateSchema.parse(await req.json());

    const payment = await prisma.payment.findUnique({ where: { orderId } });
    if (!payment || payment.userId !== user.id) {
      return NextResponse.json(
        { error: "Transaksi tidak ditemukan." },
        { status: 404 }
      );
    }

    const result = await processPaymentWebhook({
      orderId,
      grossAmount: Number(payment.amount),
      gatewayTransactionId: `SIM-${Date.now()}`,
      paymentMethod: "qris_sandbox_sim",
      mappedStatus: status,
      paidAt: status === "PAID" ? new Date() : null,
      rawPayload: { simulated: true, status },
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
