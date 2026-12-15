import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError } from "@/lib/api-response";
import { requireUser } from "@/lib/auth";
import { ClientError } from "@/lib/errors";
import { newOrderId, openCheckout } from "@/lib/payment/checkout";
import { prisma } from "@/lib/prisma";

const retrySchema = z.object({
  referenceType: z.enum(["MEMBERSHIP", "TRAINER_BOOKING"]),
  referenceId: z.string().uuid(),
});

// Order tanpa halaman bayar yang baru dibuat dianggap masih disiapkan oleh request lain.
const PREPARING_WINDOW_MS = 30_000;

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

    const reference =
      referenceType === "MEMBERSHIP"
        ? { userMembershipId: referenceId }
        : { trainerBookingId: referenceId };

    // One transaction per reference: touching the reference row makes concurrent
    // retries (double click) wait, so only one of them creates an order.
    const outcome = await prisma.$transaction(async (tx) => {
      if (referenceType === "MEMBERSHIP") {
        await tx.userMembership.update({
          where: { id: referenceId },
          data: { updatedAt: new Date() },
        });
      } else {
        await tx.trainerBooking.update({
          where: { id: referenceId },
          data: { updatedAt: new Date() },
        });
      }

      const open = await tx.payment.findFirst({
        where: {
          userId: user.id,
          status: "UNPAID",
          expiresAt: { gt: new Date() },
          ...reference,
        },
        orderBy: { createdAt: "desc" },
      });
      // An order whose payment page is still open is reused, so the member can never pay twice.
      if (open?.checkoutUrl) return { kind: "reuse" as const, payment: open };
      if (open && Date.now() - open.createdAt.getTime() < PREPARING_WINDOW_MS) {
        throw new ClientError("Pembayaran sedang disiapkan. Coba lagi beberapa detik.", 409);
      }

      // Save the payment before opening a payment page, so every payment Midtrans takes has a row.
      const payment = await tx.payment.create({
        data: {
          userId: user.id,
          referenceType,
          ...reference,
          amount,
          orderId: newOrderId(referenceType === "MEMBERSHIP" ? "MEM" : "TRB"),
          idempotencyKey: crypto.randomUUID(),
          status: "UNPAID",
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });
      return { kind: "created" as const, payment };
    });

    if (outcome.kind === "reuse") {
      const open = outcome.payment;
      return NextResponse.json({
        payment: open,
        checkout: {
          gateway: "midtrans",
          token: null,
          redirectUrl: open.checkoutUrl,
          expiresAt: open.expiresAt,
        },
      });
    }

    const { payment } = outcome;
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
