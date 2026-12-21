import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { cancelCashRequest } from "@/lib/payment/cash";

export async function DELETE(_req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const user = await requireUser();
    await cancelCashRequest(user.id, z.string().uuid().parse((await params).paymentId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
