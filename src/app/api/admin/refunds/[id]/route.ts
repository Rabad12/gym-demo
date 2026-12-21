import { Prisma, Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const refundSchema = z.object({
  note: z.string().trim().min(3, "Isi catatan refund, misalnya nomor referensi transfer.").max(300),
});

const notWaiting = () =>
  NextResponse.json({ error: "Pembayaran ini tidak sedang menunggu refund." }, { status: 404 });

// Records that the admin already sent the money back (Midtrans dashboard or transfer).
export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireRole([Role.ADMIN]);
    const id = z.string().uuid().parse((await context.params).id);
    const { note } = refundSchema.parse(await req.json());

    const payment = await prisma.payment.findUnique({
      where: { id },
      select: { status: true, amount: true, rawPayload: true },
    });
    if (payment?.status !== "REFUND_NEEDED") return notWaiting();

    // Kept next to the gateway payload, so there is a trail without a new column.
    const raw = payment.rawPayload;
    const previous = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { gateway: raw };
    const refund = {
      amount: Number(payment.amount),
      note,
      refundedBy: admin.id,
      refundedAt: new Date().toISOString(),
    };

    const { count } = await prisma.payment.updateMany({
      where: { id, status: "REFUND_NEEDED" },
      data: { status: "REFUNDED", rawPayload: { ...previous, refund } as Prisma.InputJsonValue },
    });
    if (count === 0) return notWaiting();
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
