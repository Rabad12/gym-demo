import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { BOOKING_HOLD_MINUTES } from "@/lib/env";
import { openCheckout, openPaymentFor, type OrderReference } from "@/lib/payment/checkout";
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
    let reference: OrderReference;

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
      reference = { referenceType, userMembershipId: referenceId };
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
      reference = { referenceType, trainerBookingId: referenceId };
    }

    const { payment, reused } = await prisma.$transaction(async (tx) => {
      // Paying again gives the booking a fresh hold, so the payment window never outlives the hold.
      if (reference.referenceType === "TRAINER_BOOKING") {
        await tx.trainerBooking.update({
          where: { id: reference.trainerBookingId },
          data: { holdExpiresAt: new Date(Date.now() + BOOKING_HOLD_MINUTES * 60 * 1000) },
        });
      }
      return openPaymentFor(tx, { userId: user.id, amount, reference });
    });

    if (reused) {
      return NextResponse.json({
        payment,
        checkout: {
          gateway: "midtrans",
          token: null,
          redirectUrl: payment.checkoutUrl,
          expiresAt: payment.expiresAt,
        },
      });
    }

    const checkout = await openCheckout({
      paymentId: payment.id,
      orderId: payment.orderId,
      amount,
      itemName,
      user,
      onFailed: () =>
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: "FAILED" },
        }),
    });

    return NextResponse.json({ payment, checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
