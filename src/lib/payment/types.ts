import type { PaymentStatus } from "@prisma/client";

export const DONE_PAYMENT_STATUSES = ["PAID", "REFUND_NEEDED", "REFUNDED"] as const;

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
  grossAmount: number;
  paidAt: Date | null;
  rawPayload: unknown;
}
