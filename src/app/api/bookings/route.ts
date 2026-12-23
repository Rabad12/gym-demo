import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { validateBookingAgainstSchedule } from "@/lib/booking";
import { BOOKING_HOLD_MINUTES, MAX_UNPAID_BOOKINGS, MAX_UNPAID_BOOKINGS_PER_DAY } from "@/lib/env";
import { ClientError } from "@/lib/errors";
import { activeMembershipWhere } from "@/lib/membership";
import { newOrderId, openCheckout, publicPayment } from "@/lib/payment/checkout";
import { DONE_PAYMENT_STATUSES } from "@/lib/payment/types";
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

    const membership = await prisma.userMembership.findFirst({
      where: { userId: member.id, ...activeMembershipWhere(new Date()) },
      select: { id: true },
    });
    if (!membership) {
      return NextResponse.json(
        { error: "Kamu perlu membership aktif untuk booking trainer. Beli paket dulu." },
        { status: 403 }
      );
    }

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
    const orderId = newOrderId("TRB");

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

      // The DB constraint only stops two members on one trainer. One member on two trainers at
      // the same time is checked here; the lock makes two tabs booking at once wait for each other.
      await tx.user.update({ where: { id: member.id }, data: { updatedAt: now } });
      const ownClash = await tx.trainerBooking.findFirst({
        where: {
          memberId: member.id,
          sessionStart: { lt: sessionEnd },
          sessionEnd: { gt: sessionStart },
          OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }],
        },
        select: { trainer: { select: { user: { select: { fullName: true } } } } },
      });
      if (ownClash) {
        throw new ClientError(`Kamu sudah punya sesi dengan ${ownClash.trainer.user.fullName} di jam itu.`, 409);
      }
      const unpaid = await tx.trainerBooking.count({
        where: { memberId: member.id, status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } },
      });
      if (unpaid >= MAX_UNPAID_BOOKINGS) {
        throw new ClientError(`Masih ada ${unpaid} sesi yang belum dibayar. Bayar atau batalkan dulu.`, 409);
      }

      // Cancelled and lapsed holds count too. A failed payment frees the slot at once, so it does not.
      const unpaidToday = await tx.trainerBooking.count({
        where: {
          memberId: member.id,
          createdAt: { gt: new Date(now.getTime() - 86_400_000) },
          payments: { none: { status: { in: [...DONE_PAYMENT_STATUSES, "FAILED"] } } },
        },
      });
      if (unpaidToday >= MAX_UNPAID_BOOKINGS_PER_DAY) {
        throw new ClientError("Terlalu banyak booking yang tidak dibayar dalam 24 jam. Coba lagi besok.", 429);
      }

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

    const checkout = await openCheckout({
      paymentId: payment.id,
      orderId,
      amount,
      itemName: `Sesi PT ${trainer.user.fullName}`,
      user: member,
      onFailed: () =>
        prisma.$transaction([
          prisma.trainerBooking.update({
            where: { id: booking.id },
            data: { status: "CANCELLED" },
          }),
          prisma.payment.update({
            where: { id: payment.id },
            data: { status: "FAILED" },
          }),
        ]),
    });

    return NextResponse.json({ booking, payment: publicPayment(payment), checkout }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
