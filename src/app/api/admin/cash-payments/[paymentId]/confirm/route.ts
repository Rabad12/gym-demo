import { Role } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireRole } from "@/lib/auth";
import { confirmCash } from "@/lib/payment/cash";

export async function POST(_req: Request, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const admin = await requireRole([Role.ADMIN]);
    const paymentId = z.string().uuid().parse((await params).paymentId);
    return NextResponse.json({ status: await confirmCash({ paymentId, adminId: admin.id, now: new Date() }) });
  } catch (err) {
    return handleApiError(err);
  }
}
