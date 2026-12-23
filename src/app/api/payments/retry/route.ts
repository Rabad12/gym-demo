import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { BOOKING_HOLD_MINUTES } from "@/lib/env";
import { openCheckout, openPaymentFor, publicPayment, type OrderReference } from "@/lib/payment/checkout";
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
    // Latest hold a new payment may give the booking (booking time + two holds).
    let holdCap: Date | null = null;
    // The hold before this retry, restored if Midtrans fails and no usable payment page exists.
    let previousHold: Date | null = null;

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
      holdCap = new Date(booking.createdAt.getTime() + 2 * BOOKING_HOLD_MINUTES * 60 * 1000);
      previousHold = booking.holdExpiresAt;
    }

    const { payment, reused } = await prisma.$transaction(async (tx) => {
      const opened = await openPaymentFor(tx, { userId: user.id, amount, reference });
      // Only a new payment gets a fresh hold, and never past the cap, so "Bayar Ulang" cannot keep a
      // slot forever. A payment arriving after the hold still confirms the booking if the slot is free.
      if (reference.referenceType === "TRAINER_BOOKING" && holdCap && !opened.reused) {
        const fresh = new Date(Date.now() + BOOKING_HOLD_MINUTES * 60 * 1000);
        await tx.trainerBooking.update({
          where: { id: reference.trainerBookingId },
          data: { holdExpiresAt: fresh < holdCap ? fresh : holdCap },
        });
      }
      return opened;
    });

    if (reused) {
      return NextResponse.json({
        payment: publicPayment(payment),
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
        prisma.$transaction([
          prisma.payment.updateMany({ where: { id: payment.id, status: "UNPAID" }, data: { status: "FAILED" } }),
          // The retry gave the booking a fresh hold before Midtrans failed; put the old one back.
          ...(reference.referenceType === "TRAINER_BOOKING"
            ? [
                prisma.trainerBooking.updateMany({
                  where: { id: reference.trainerBookingId, status: "PENDING_PAYMENT" },
                  data: { holdExpiresAt: previousHold },
                }),
              ]
            : []),
        ]),
    });

    return NextResponse.json({ payment: publicPayment(payment), checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
