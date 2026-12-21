import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { ClientError } from "@/lib/errors";
import { requestCash } from "@/lib/payment/cash";
import { pendingMembershipFor } from "@/lib/payment/checkout";
import { prisma } from "@/lib/prisma";

// planId: chosen straight from the plan list. userMembershipId: from a card still waiting for payment.
const cashSchema = z.union([
  z.object({ planId: z.string().uuid() }),
  z.object({ userMembershipId: z.string().uuid() }),
]);

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const body = cashSchema.parse(await req.json());

    const plan = "planId" in body ? await prisma.membershipPlan.findUnique({ where: { id: body.planId } }) : null;
    if ("planId" in body && !plan?.isActive) throw new ClientError("Paket membership tidak tersedia.", 404);

    const payment = await prisma.$transaction(async (tx) => {
      const userMembershipId = plan
        ? (await pendingMembershipFor(tx, user.id, plan)).id
        : (body as { userMembershipId: string }).userMembershipId;
      return requestCash(tx, { userId: user.id, userMembershipId, now: new Date() });
    });

    return NextResponse.json({ payment: { id: payment.id, expiresAt: payment.expiresAt } }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
