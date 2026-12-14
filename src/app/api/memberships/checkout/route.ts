import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { createMidtransCheckout } from "@/lib/payment/midtrans";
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

    // Save the order before opening a payment page, so every payment Midtrans takes has a row.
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
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });

      return { membership, payment };
    });

    let checkout;
    try {
      checkout = await createMidtransCheckout({
        orderId,
        amount,
        itemName: `Membership ${plan.name}`,
        customer: {
          fullName: user.fullName,
          email: user.email,
          phoneNumber: user.phoneNumber,
        },
      });
    } catch (gatewayError) {
      await prisma.$transaction([
        prisma.userMembership.update({
          where: { id: result.membership.id },
          data: { status: "CANCELLED" },
        }),
        prisma.payment.update({
          where: { id: result.payment.id },
          data: { status: "FAILED" },
        }),
      ]);
      throw gatewayError;
    }

    if (checkout.redirectUrl) {
      // Kept so "bayar ulang" reopens this page instead of opening a second order.
      await prisma.payment.update({
        where: { id: result.payment.id },
        data: { checkoutUrl: checkout.redirectUrl },
      });
    }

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
