import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { createMidtransCheckout } from "@/lib/payment/midtrans";
import { prisma } from "@/lib/prisma";

const retrySchema = z.object({
  referenceType: z.enum(["MEMBERSHIP", "TRAINER_BOOKING"]),
  referenceId: z.string().uuid(),
});

export async function POST(req: Request) {
  try {
    const user = await requireUser();
    const { referenceType, referenceId } = retrySchema.parse(await req.json());

    let amount = 0;
    let itemName = "Gym Transaction";

    if (referenceType === "MEMBERSHIP") {
      const membership = await prisma.userMembership.findFirst({
        where: { id: referenceId, userId: user.id },
        include: { plan: true },
      });
      if (!membership || membership.status !== "PENDING") {
        return NextResponse.json(
          { error: "Membership tidak dalam status menunggu pembayaran." },
          { status: 400 }
        );
      }
      amount = Number(membership.snapshotPrice);
      itemName = `Membership ${membership.plan.name}`;
    } else {
      const booking = await prisma.trainerBooking.findFirst({
        where: { id: referenceId, memberId: user.id },
        include: { trainer: { include: { user: true } } },
      });
      if (!booking || booking.status !== "PENDING_PAYMENT") {
        return NextResponse.json(
          { error: "Booking trainer tidak dalam status menunggu pembayaran." },
          { status: 400 }
        );
      }
      if (booking.holdExpiresAt && booking.holdExpiresAt < new Date()) {
        return NextResponse.json(
          { error: "Batas waktu hold slot 15 menit sudah habis. Silakan buat booking baru." },
          { status: 409 }
        );
      }
      const hours =
        (booking.sessionEnd.getTime() - booking.sessionStart.getTime()) /
        (60 * 60 * 1000);
      amount = Math.round(Number(booking.snapshotHourlyRate) * hours);
      itemName = `Sesi PT ${booking.trainer.user.fullName}`;
    }

    // An order whose payment page is still open is reused, so the member can never pay twice.
    const openPayment = await prisma.payment.findFirst({
      where: {
        userId: user.id,
        status: "UNPAID",
        expiresAt: { gt: new Date() },
        checkoutUrl: { not: null },
        ...(referenceType === "MEMBERSHIP"
          ? { userMembershipId: referenceId }
          : { trainerBookingId: referenceId }),
      },
      orderBy: { createdAt: "desc" },
    });
    if (openPayment) {
      return NextResponse.json({
        payment: openPayment,
        checkout: {
          gateway: "midtrans",
          token: null,
          redirectUrl: openPayment.checkoutUrl,
          expiresAt: openPayment.expiresAt,
        },
      });
    }

    const prefix = referenceType === "MEMBERSHIP" ? "MEM" : "TRB";
    const orderId = `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    // Save the payment before opening a payment page, so every payment Midtrans takes has a row.
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        referenceType,
        userMembershipId: referenceType === "MEMBERSHIP" ? referenceId : null,
        trainerBookingId:
          referenceType === "TRAINER_BOOKING" ? referenceId : null,
        amount,
        orderId,
        idempotencyKey: crypto.randomUUID(),
        status: "UNPAID",
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    let checkout;
    try {
      checkout = await createMidtransCheckout({
        orderId,
        amount,
        itemName,
        customer: {
          fullName: user.fullName,
          email: user.email,
          phoneNumber: user.phoneNumber,
        },
      });
    } catch (gatewayError) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: "FAILED" },
      });
      throw gatewayError;
    }

    if (checkout.redirectUrl) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { checkoutUrl: checkout.redirectUrl },
      });
    }

    return NextResponse.json({ payment, checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
