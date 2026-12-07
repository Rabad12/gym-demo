import { Prisma } from "@prisma/client";
import { computeMembershipPeriod } from "@/lib/membership";
import { prisma } from "@/lib/prisma";
import type { NormalizedWebhookEvent } from "./types";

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
  event: NormalizedWebhookEvent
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

    if (!payment) {
      throw new Error(`Payment tidak ditemukan untuk orderId=${event.orderId}`);
    }

    // Idempotency guard: if already PAID, ignore repeated gateway notifications safely.
    if (payment.status === "PAID") {
      return {
        handled: true,
        alreadyProcessed: true,
        paymentId: payment.id,
        status: payment.status,
      };
    }

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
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

    if (event.mappedStatus === "PAID") {
      if (payment.referenceType === "MEMBERSHIP" && payment.userMembership) {
        const now = new Date();
        const latestActive = await tx.userMembership.findFirst({
          where: {
            userId: payment.userId,
            status: "ACTIVE",
            endDate: { gt: now },
            id: { not: payment.userMembership.id },
          },
          orderBy: { endDate: "desc" },
        });

        const { startDate, endDate } = computeMembershipPeriod({
          existingActiveEndDate: latestActive?.endDate,
          durationDays: payment.userMembership.plan.durationDays,
          now,
        });

        await tx.userMembership.update({
          where: { id: payment.userMembership.id },
          data: {
            status: "ACTIVE",
            startDate,
            endDate,
          },
        });
      } else if (
        payment.referenceType === "TRAINER_BOOKING" &&
        payment.trainerBooking
      ) {
        if (payment.trainerBooking.status === "PENDING_PAYMENT") {
          await tx.trainerBooking.update({
            where: { id: payment.trainerBooking.id },
            data: {
              status: "CONFIRMED",
              holdExpiresAt: null,
            },
          });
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

    return {
      handled: true,
      alreadyProcessed: false,
      paymentId: updatedPayment.id,
      status: updatedPayment.status,
    };
  });
}
