import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { syncPaymentFromGateway } from "@/lib/payment/sync";
import { DONE_PAYMENT_STATUSES } from "@/lib/payment/types";
import { prisma } from "@/lib/prisma";
import { rateLimited } from "@/lib/rate-limit";

const syncSchema = z.object({
  orderId: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[A-Za-z0-9-]+$/),
});

// Asks Midtrans for the real status of one order, so the app does not wait for a webhook.
// Only the owner or an admin may ask, and the browser gets just the status back.
export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { orderId } = syncSchema.parse(await req.json());

    const payment = await prisma.payment.findUnique({
      where: { orderId },
      select: { userId: true, paymentMethod: true, status: true },
    });
    // Same 404 for "not yours" and "not found", so order ids cannot be probed.
    if (!payment || (payment.userId !== user.id && user.role !== Role.ADMIN)) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    }

    // Midtrans has never heard of a cash order; final statuses will not change there either.
    const isDone = DONE_PAYMENT_STATUSES.includes(
      payment.status as (typeof DONE_PAYMENT_STATUSES)[number]
    );
    if (payment.paymentMethod === "CASH" || isDone) {
      return NextResponse.json({ status: payment.status });
    }

    // Two dashboard tabs poll every 10s each; 30 a minute leaves room for both plus manual checks.
    if (rateLimited(`sync:${user.id}:${orderId}`, 30, 60_000)) {
      return NextResponse.json(
        { error: "Terlalu sering mengecek status. Coba lagi sebentar." },
        { status: 429 }
      );
    }

    const result = await syncPaymentFromGateway(orderId);
    if (!result) {
      return NextResponse.json({ error: "Transaksi tidak ditemukan di Midtrans." }, { status: 404 });
    }

    return NextResponse.json({ status: result.status });
  } catch (err) {
    return handleApiError(err);
  }
}
