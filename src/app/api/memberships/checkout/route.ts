import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { midtransAdapter } from "@/lib/payment/midtrans";
import { prisma } from "@/lib/prisma";

const checkoutSchema = z.object({
  planId: z.string().uuid("ID paket tidak valid"),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { planId } = checkoutSchema.parse(await req.json());

    const plan = await prisma.membershipPlan.findUnique({
      where: { id: planId },
    });

    if (!plan || !plan.isActive) {
      return NextResponse.json(
        { error: "Paket membership tidak tersedia." },
        { status: 404 }
      );
    }

    const orderId = `MEM-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const idempotencyKey = crypto.randomUUID();
    const amount = Number(plan.price);

    const checkout = await midtransAdapter.createCheckout({
      orderId,
      amount,
      itemName: `Membership ${plan.name}`,
      customer: {
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
      },
    });

    const result = await prisma.$transaction(async (tx) => {
      const membership = await tx.userMembership.create({
        data: {
          userId: user.id,
          planId: plan.id,
          snapshotPrice: plan.price,
          status: "PENDING",
        },
      });

      const payment = await tx.payment.create({
        data: {
          userId: user.id,
          referenceType: "MEMBERSHIP",
          userMembershipId: membership.id,
          amount: plan.price,
          orderId,
          idempotencyKey,
          status: "UNPAID",
          expiresAt: checkout.expiresAt,
        },
      });

      return { membership, payment };
    });

    return NextResponse.json(
      {
        membership: result.membership,
        payment: result.payment,
        checkout,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
