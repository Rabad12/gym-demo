import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { validateBookingAgainstSchedule } from "@/lib/booking";
import { BOOKING_HOLD_MINUTES } from "@/lib/env";
import { createMidtransCheckout } from "@/lib/payment/midtrans";
import { prisma } from "@/lib/prisma";

const createBookingSchema = z.object({
  trainerId: z.string().uuid(),
  sessionStart: z.string().datetime(),
  sessionEnd: z.string().datetime(),
  notes: z.string().max(500).optional(),
});

export async function POST(req: Request) {
  try {
    const member = await requireUser();
    const body = createBookingSchema.parse(await req.json());
    const sessionStart = new Date(body.sessionStart);
    const sessionEnd = new Date(body.sessionEnd);

    const trainer = await prisma.trainerProfile.findUnique({
      where: { id: body.trainerId },
      include: {
        user: true,
        schedules: true,
        timeOffs: {
          where: {
            startAt: { lt: sessionEnd },
            endAt: { gt: sessionStart },
          },
        },
      },
    });

    if (!trainer || !trainer.isAvailable) {
      return NextResponse.json(
        { error: "Trainer tidak ditemukan atau tidak tersedia." },
        { status: 404 }
      );
    }

    if (trainer.userId === member.id) {
      return NextResponse.json(
        { error: "Trainer tidak dapat memesan sesi untuk dirinya sendiri." },
        { status: 400 }
      );
    }

    const validation = validateBookingAgainstSchedule({
      sessionStart,
      sessionEnd,
      schedules: trainer.schedules,
      timeOffs: trainer.timeOffs.map((t) => ({ start: t.startAt, end: t.endAt })),
    });

    if (!validation.ok) {
      return NextResponse.json({ error: validation.message }, { status: 400 });
    }

    const now = new Date();
    const holdExpiresAt = new Date(
      now.getTime() + BOOKING_HOLD_MINUTES * 60 * 1000
    );
    const amount = Math.round(
      Number(trainer.hourlyRate) * validation.durationHours
    );
    const orderId = `TRB-${Date.now()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    // Acquire DB slot hold first; PostgreSQL EXCLUDE USING gist enforces anti-double-booking.
    const { booking, payment } = await prisma.$transaction(async (tx) => {
      await tx.trainerBooking.updateMany({
        where: {
          trainerId: trainer.id,
          status: "PENDING_PAYMENT",
          holdExpiresAt: { lte: now },
        },
        data: { status: "CANCELLED" },
      });

      const createdBooking = await tx.trainerBooking.create({
        data: {
          memberId: member.id,
          trainerId: trainer.id,
          sessionStart,
          sessionEnd,
          status: "PENDING_PAYMENT",
          holdExpiresAt,
          snapshotHourlyRate: trainer.hourlyRate,
          notes: body.notes?.trim() || null,
        },
      });

      const createdPayment = await tx.payment.create({
        data: {
          userId: member.id,
          referenceType: "TRAINER_BOOKING",
          trainerBookingId: createdBooking.id,
          amount,
          orderId,
          idempotencyKey: crypto.randomUUID(),
          status: "UNPAID",
          expiresAt: holdExpiresAt,
        },
      });

      return { booking: createdBooking, payment: createdPayment };
    });

    let checkout;
    try {
      checkout = await createMidtransCheckout({
        orderId,
        amount,
        itemName: `Sesi PT ${trainer.user.fullName}`,
        customer: {
          fullName: member.fullName,
          email: member.email,
          phoneNumber: member.phoneNumber,
        },
      });
    } catch (gatewayError) {
      // Same as membership checkout: the hold is released and the order is marked failed.
      await prisma.$transaction([
        prisma.trainerBooking.update({
          where: { id: booking.id },
          data: { status: "CANCELLED" },
        }),
        prisma.payment.update({
          where: { id: payment.id },
          data: { status: "FAILED" },
        }),
      ]);
      throw gatewayError;
    }

    if (checkout.redirectUrl) {
      // Kept so "bayar ulang" reopens this page instead of opening a second order.
      await prisma.payment.update({
        where: { id: payment.id },
        data: { checkoutUrl: checkout.redirectUrl },
      });
    }

    return NextResponse.json({ booking, payment, checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
