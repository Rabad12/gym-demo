import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { rejectCash } from "@/lib/payment/cash";

export async function POST(_req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    await requireRole([Role.ADMIN]);
    await rejectCash(z.string().uuid().parse((await params).paymentId));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err);
  }
}
