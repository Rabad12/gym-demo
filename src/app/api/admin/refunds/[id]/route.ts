import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Records that the admin already sent the money back (Midtrans dashboard or transfer).
export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireRole([Role.ADMIN]);
    const id = z.string().uuid().parse((await context.params).id);

    const { count } = await prisma.payment.updateMany({
      where: { id, status: "REFUND_NEEDED" },
      data: { status: "REFUNDED" },
    });
    if (count === 0) {
      return NextResponse.json(
        { error: "Pembayaran ini tidak sedang menunggu refund." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
