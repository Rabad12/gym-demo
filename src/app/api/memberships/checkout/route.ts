import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { openCheckout, openPaymentFor } from "@/lib/payment/checkout";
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

    const { membership, payment, reused, amount } = await prisma.$transaction(async (tx) => {
      // Lock the member first, so two clicks at once run one after the other.
      await tx.user.update({ where: { id: user.id }, data: { updatedAt: new Date() } });

      // A member still waiting to pay for this plan keeps that membership; a new click reuses it.
      const membership =
        (await tx.userMembership.findFirst({
          where: { userId: user.id, planId: plan.id, status: "PENDING" },
          orderBy: { createdAt: "desc" },
        })) ??
        (await tx.userMembership.create({
          data: {
            userId: user.id,
            planId: plan.id,
            snapshotPrice: plan.price,
            status: "PENDING",
          },
        }));

      const amount = Number(membership.snapshotPrice);
      const order = await openPaymentFor(tx, {
        userId: user.id,
        amount,
        reference: { referenceType: "MEMBERSHIP", userMembershipId: membership.id },
      });
      return { membership, amount, ...order };
    });

    if (reused) {
      return NextResponse.json(
        {
          membership,
          payment,
          checkout: {
            gateway: "midtrans",
            token: null,
            redirectUrl: payment.checkoutUrl,
            expiresAt: payment.expiresAt,
          },
        },
        { status: 201 }
      );
    }

    const checkout = await openCheckout({
      paymentId: payment.id,
      orderId: payment.orderId,
      amount,
      itemName: `Membership ${plan.name}`,
      user,
      onFailed: () =>
        prisma.$transaction([
          prisma.userMembership.update({
            where: { id: membership.id },
            data: { status: "CANCELLED" },
          }),
          prisma.payment.update({
            where: { id: payment.id },
            data: { status: "FAILED" },
          }),
        ]),
    });

    return NextResponse.json(
      {
        membership,
        payment,
        checkout,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
