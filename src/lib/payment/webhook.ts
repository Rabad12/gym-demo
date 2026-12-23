import { Prisma } from "@prisma/client";
import { fitsSchedule } from "@/lib/booking";
import { ClientError } from "@/lib/errors";
import { computeMembershipPeriod } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import { DONE_PAYMENT_STATUSES, type NormalizedWebhookEvent } from "./types";

export interface WebhookProcessResult {
  handled: boolean;
  alreadyProcessed: boolean;
  paymentId: string;
  status: string;
}

/**
 * Idempotent atomic payment processor (PRD Epic 4 FR-4.4).
 * Uses a single Prisma transaction to update Payment + Membership/Booking cleanly.
 */
export async function processPaymentWebhook(
  event: NormalizedWebhookEvent,
  options?: { requireUnpaid?: boolean }
): Promise<WebhookProcessResult> {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { orderId: event.orderId },
      include: {
        userMembership: {
          include: { plan: true },
        },
        trainerBooking: true,
      },
    });

    // Unknown order: answer 200 (handled: false) so Midtrans does not keep retrying.
    if (!payment) {
      console.error(`[webhook] Payment tidak ditemukan untuk orderId=${event.orderId}`);
      return { handled: false, alreadyProcessed: false, paymentId: "", status: "" };
    }

    // Refund or chargeback at Midtrans after the order was paid. Admins see it in their notifications.
    if (event.reversed && payment.status === "PAID") {
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: "PAID" },
        data: { status: event.mappedStatus, rawPayload: event.rawPayload as Prisma.InputJsonValue },
      });
      if (count > 0 && event.mappedStatus === "REFUNDED") {
        // shortcut: a renewal stacked after this membership keeps its own start date, move it by hand if that happens.
        if (payment.userMembership) {
          await tx.userMembership.updateMany({
            where: { id: payment.userMembership.id, status: "ACTIVE" },
            data: { status: "CANCELLED" },
          });
        }
        if (payment.trainerBooking) {
          await tx.trainerBooking.updateMany({
            where: { id: payment.trainerBooking.id, status: "CONFIRMED", sessionStart: { gt: new Date() } },
            data: { status: "CANCELLED", cancelReason: "Pembayaran dikembalikan lewat Midtrans" },
          });
        }
      }
      return { handled: true, alreadyProcessed: count === 0, paymentId: payment.id, status: event.mappedStatus };
    }

    const done = DONE_PAYMENT_STATUSES.includes(
      payment.status as (typeof DONE_PAYMENT_STATUSES)[number]
    );
    if (done || (options?.requireUnpaid && payment.status !== "UNPAID")) {
      return {
        handled: true,
        alreadyProcessed: true,
        paymentId: payment.id,
        status: payment.status,
      };
    }

    // Claim the row with a conditional update. Two copies of the same notification
    // racing each other: the second one finds count 0 and stops here.
    const claimed = await tx.payment.updateMany({
      where: options?.requireUnpaid
        // A cash request must still be open at the moment of the write, not just when it was read.
        ? { id: payment.id, status: "UNPAID", expiresAt: { gt: new Date() } }
        : { id: payment.id, status: { notIn: [...DONE_PAYMENT_STATUSES] } },
      data: {
        status: event.mappedStatus,
        paymentGatewayId:
          event.gatewayTransactionId ?? payment.paymentGatewayId,
        paymentMethod: event.paymentMethod ?? payment.paymentMethod,
        paidAt:
          event.mappedStatus === "PAID"
            ? event.paidAt ?? new Date()
            : payment.paidAt,
        rawPayload: event.rawPayload as Prisma.InputJsonValue,
      },
    });
    if (claimed.count === 0) {
      return {
        handled: true,
        alreadyProcessed: true,
        paymentId: payment.id,
        status: payment.status,
      };
    }

    // Set when money came in but the membership/booking cannot use it.
    let needsRefund = false;

    // The amount Midtrans charged must be the price we stored; otherwise the item is not given.
    const amountMatches = Number(payment.amount) === event.grossAmount;
    if (event.mappedStatus === "PAID" && !amountMatches) {
      needsRefund = true;
      console.error(`[webhook] AMOUNT MISMATCH orderId=${event.orderId} paid=${event.grossAmount} expected=${payment.amount}`);
    }

    if (event.mappedStatus === "PAID" && amountMatches) {
      const now = new Date();
      const membership = payment.userMembership;
      const booking = payment.trainerBooking;

      if (payment.referenceType === "MEMBERSHIP" && membership) {
        if (options?.requireUnpaid && membership.status !== "PENDING") {
          throw new ClientError("Membership sudah aktif atau dibatalkan. Jangan terima uangnya.", 409);
        }
        if (membership.status === "ACTIVE") {
          // A second payment for the same membership (e.g. old + retry page both paid).
          needsRefund = true;
          console.error(
            `[webhook] REFUND NEEDED: membership ${membership.id} already active, extra payment orderId=${event.orderId}`
          );
        } else {
          // Serialize activations per member, so two payments cannot stack on the same end date.
          await tx.user.update({ where: { id: payment.userId }, data: { updatedAt: now } });
          const latestActive = await tx.userMembership.findFirst({
            where: {
              userId: payment.userId,
              status: "ACTIVE",
              endDate: { gt: now },
              id: { not: membership.id },
            },
            orderBy: { endDate: "desc" },
          });

          const { startDate, endDate } = computeMembershipPeriod({
            existingActiveEndDate: latestActive?.endDate,
            durationDays: membership.snapshotDurationDays ?? membership.plan.durationDays,
            now,
          });

          await tx.userMembership.update({
            where: { id: membership.id },
            data: { status: "ACTIVE", startDate, endDate },
          });
        }
      } else if (payment.referenceType === "TRAINER_BOOKING" && booking) {
        let canConfirm = booking.status === "PENDING_PAYMENT";

        // Paid after the hold ran out or an older payment expired: revive it if the slot is still free
        // and in the future. A cancel by a person must not come back: the trainer or an admin leaves
        // a cancelReason, the member's own cancel clears holdExpiresAt.
        if (
          booking.status === "CANCELLED" &&
          !booking.cancelReason &&
          booking.holdExpiresAt &&
          booking.sessionStart > now
        ) {
          // Same member lock as POST /api/bookings, so revival cannot double-book across trainers.
          await tx.user.update({ where: { id: booking.memberId }, data: { updatedAt: now } });
          // Expired holds still count in the DB overlap constraint, so release them first.
          await tx.trainerBooking.updateMany({
            where: {
              trainerId: booking.trainerId,
              status: "PENDING_PAYMENT",
              holdExpiresAt: { lte: now },
            },
            data: { status: "CANCELLED" },
          });
          // Neither the trainer nor the member may already have another session at that time.
          const clash = await tx.trainerBooking.findFirst({
            where: {
              OR: [{ trainerId: booking.trainerId }, { memberId: booking.memberId }],
              AND: [{ OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }] }],
              id: { not: booking.id },
              sessionStart: { lt: booking.sessionEnd },
              sessionEnd: { gt: booking.sessionStart },
            },
          });
          if (!clash) {
            const [schedules, timeOff] = await Promise.all([
              tx.trainerSchedule.findMany({ where: { trainerId: booking.trainerId } }),
              tx.trainerTimeOff.findFirst({
                where: {
                  trainerId: booking.trainerId,
                  startAt: { lt: booking.sessionEnd },
                  endAt: { gt: booking.sessionStart },
                },
              }),
            ]);
            canConfirm = fitsSchedule(booking.sessionStart, booking.sessionEnd, schedules) && !timeOff;
          }
        }

        if (canConfirm) {
          await tx.trainerBooking.update({
            where: { id: booking.id },
            data: { status: "CONFIRMED", holdExpiresAt: null },
          });
        } else {
          needsRefund = true;
          console.error(
            `[webhook] REFUND NEEDED: booking ${booking.id} is ${booking.status}, payment orderId=${event.orderId}`
          );
        }
      }
    } else if (
      event.mappedStatus === "FAILED" ||
      event.mappedStatus === "EXPIRED"
    ) {
      // Release booking hold if payment failed/expired while still pending payment.
      if (
        payment.referenceType === "TRAINER_BOOKING" &&
        payment.trainerBooking &&
        payment.trainerBooking.status === "PENDING_PAYMENT"
      ) {
        await tx.trainerBooking.update({
          where: { id: payment.trainerBooking.id },
          data: { status: "CANCELLED" },
        });
      }
    }

    if (needsRefund) {
      // Admin sees these on the dashboard and refunds them in the Midtrans dashboard.
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: "REFUND_NEEDED" },
      });
    }

    return {
      handled: true,
      alreadyProcessed: false,
      paymentId: payment.id,
      status: needsRefund ? "REFUND_NEEDED" : event.mappedStatus,
    };
  });
}
