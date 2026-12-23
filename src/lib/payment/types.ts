import type { PaymentStatus } from "@prisma/client";

export const DONE_PAYMENT_STATUSES = ["PAID", "REFUND_NEEDED", "REFUNDED"] as const;

// Midtrans statuses for money that went back after it was paid.
export const REVERSED_STATUSES = ["refund", "partial_refund", "chargeback", "partial_chargeback"];

export interface CreateGatewayCheckoutInput {
  orderId: string;
  amount: number;
  itemName: string;
  customer: {
    fullName: string;
    email: string;
    phoneNumber?: string | null;
  };
}

export interface CreateGatewayCheckoutResult {
  gateway: "midtrans" | "mock";
  token: string | null;
  redirectUrl: string | null;
  expiresAt: Date;
}

export interface NormalizedWebhookEvent {
  orderId: string;
  gatewayTransactionId: string | null;
  paymentMethod: string | null;
  mappedStatus: PaymentStatus;
  /** Midtrans returned some or all of the money; mappedStatus is REFUNDED only when all of it. */
  reversed?: boolean;
  grossAmount: number;
  paidAt: Date | null;
  rawPayload: unknown;
}
