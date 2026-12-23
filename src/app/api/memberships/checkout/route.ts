import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { openCheckout, openPaymentFor, pendingMembershipFor, publicPayment } from "@/lib/payment/checkout";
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
      const membership = await pendingMembershipFor(tx, user.id, plan);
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
          payment: publicPayment(payment),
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
          prisma.userMembership.updateMany({
            where: { id: membership.id, status: "PENDING" },
            data: { status: "CANCELLED" },
          }),
          prisma.payment.updateMany({
            where: { id: payment.id, status: "UNPAID" },
            data: { status: "FAILED" },
          }),
        ]),
    });

    return NextResponse.json(
      {
        membership,
        payment: publicPayment(payment),
        checkout,
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
