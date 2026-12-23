import { fetchMidtransStatus, mapMidtransTransactionStatus } from "./midtrans";
import { REVERSED_STATUSES } from "./types";
import { processPaymentWebhook, type WebhookProcessResult } from "./webhook";

// Reads one order's status from Midtrans and applies it, the same way the webhook does.
// Returns null when Midtrans has no such order.
export async function syncPaymentFromGateway(orderId: string): Promise<WebhookProcessResult | null> {
  const status = await fetchMidtransStatus(orderId);
  if (!status) return null;

  const mappedStatus = mapMidtransTransactionStatus(status.transaction_status, status.fraud_status);
  return processPaymentWebhook({
    orderId: status.order_id,
    gatewayTransactionId: status.transaction_id ?? null,
    paymentMethod: status.payment_type ?? null,
    mappedStatus,
    reversed: REVERSED_STATUSES.includes(status.transaction_status),
    grossAmount: Number(status.gross_amount),
    // Midtrans sends "YYYY-MM-DD HH:mm:ss" in WIB with no zone.
    paidAt: status.settlement_time
      ? new Date(`${status.settlement_time.replace(" ", "T")}+07:00`)
      : mappedStatus === "PAID"
        ? new Date()
        : null,
    rawPayload: status,
  });
}
