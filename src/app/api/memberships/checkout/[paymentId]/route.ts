import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { cancelOnlinePayment } from "@/lib/payment/cancel-online";

export async function DELETE(_req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const user = await requireUser();
    await cancelOnlinePayment(user.id, z.string().uuid().parse((await params).paymentId), new Date());
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
