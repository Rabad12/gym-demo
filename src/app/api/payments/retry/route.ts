import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { midtransAdapter } from "@/lib/payment/midtrans";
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

    const prefix = referenceType === "MEMBERSHIP" ? "MEM" : "TRB";
    const orderId = `${prefix}-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    const checkout = await midtransAdapter.createCheckout({
      orderId,
      amount,
      itemName,
      customer: {
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
      },
    });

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
        expiresAt: checkout.expiresAt,
      },
    });

    return NextResponse.json({ payment, checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
