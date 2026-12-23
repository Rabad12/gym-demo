import { ClientError } from "../errors";
import { PAYMENT_WINDOW_MINUTES } from "../env";
import type { PaymentStatus } from "@prisma/client";
import type {
  CreateGatewayCheckoutInput,
  CreateGatewayCheckoutResult,
} from "./types";

export function mapMidtransTransactionStatus(
  transactionStatus: string,
  fraudStatus?: string | null
): PaymentStatus {
  const status = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (status === "capture") {
    return fraud === "challenge" ? "UNPAID" : "PAID";
  }
  if (status === "refund" || status === "chargeback") {
    return "REFUNDED";
  }
  // After a partial return the gym still holds the rest, so the order stays paid.
  if (status === "settlement" || status === "partial_refund" || status === "partial_chargeback") {
    return "PAID";
  }
  if (status === "pending") {
    return "UNPAID";
  }
  if (status === "expire") {
    return "EXPIRED";
  }
  if (status === "deny" || status === "cancel" || status === "failure") {
    return "FAILED";
  }
  return "UNPAID";
}

// A Midtrans call that takes longer than this is treated as a failed call.
const GATEWAY_TIMEOUT_MS = 10_000;

export type MidtransMode = "sandbox" | "production" | "mock";

export interface MidtransConfig {
  mode: MidtransMode;
  endpoint: string;
  serverKey: string | null;
  statusBase: string;
}

/**
 * Satu sumber kebenaran untuk mode pembayaran.
 * - `MIDTRANS_IS_PRODUCTION=true`  -> wajib pakai key production (tanpa prefix SB-)
 * - `MIDTRANS_IS_PRODUCTION=false` -> wajib pakai key sandbox (diawali SB-Mid-server-)
 * Kombinasi yang tidak cocok biasanya berujung 401 membingungkan dari Midtrans,
 * jadi dicek di sini dengan pesan yang jelas.
 */
export function getMidtransConfig(): MidtransConfig {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim() || null;
  const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";

  if (!serverKey) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("MIDTRANS_SERVER_KEY wajib dikonfigurasi di produksi.");
    }
    return { mode: "mock", endpoint: "", serverKey: null, statusBase: "" };
  }

  const isSandboxKey = serverKey.startsWith("SB-");

  if (isProduction && isSandboxKey) {
    throw new Error(
      "MIDTRANS_IS_PRODUCTION=true tetapi MIDTRANS_SERVER_KEY masih key sandbox (diawali SB-). Ganti dengan key production dari Midtrans."
    );
  }

  if (!isProduction && !isSandboxKey) {
    throw new Error(
      "MIDTRANS_IS_PRODUCTION=false tetapi MIDTRANS_SERVER_KEY bukan key sandbox (harus diawali SB-Mid-server-). Ganti dengan key sandbox dari Midtrans."
    );
  }

  return {
    mode: isProduction ? "production" : "sandbox",
    endpoint: isProduction
      ? "https://app.midtrans.com/snap/v1/transactions"
      : "https://app.sandbox.midtrans.com/snap/v1/transactions",
    serverKey,
    statusBase: isProduction ? "https://api.midtrans.com" : "https://api.sandbox.midtrans.com",
  };
}

export async function createMidtransCheckout(
  input: CreateGatewayCheckoutInput
): Promise<CreateGatewayCheckoutResult> {
  const config = getMidtransConfig();
  const serverKey = config.serverKey;
  const expiresAt = new Date(Date.now() + PAYMENT_WINDOW_MINUTES * 60 * 1000);

  // Fallback gracefully in local dev when Midtrans sandbox credentials are not configured yet.
  if (!serverKey) {
    return {
      gateway: "mock",
      token: `mock-snap-${input.orderId}`,
      redirectUrl: null,
      expiresAt,
    };
  }

  const auth = Buffer.from(`${serverKey}:`).toString("base64");
  const response = await fetch(config.endpoint, {
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: input.orderId,
        gross_amount: Math.round(input.amount),
      },
      item_details: [
        {
          id: input.orderId,
          price: Math.round(input.amount),
          quantity: 1,
          name: input.itemName.slice(0, 50),
        },
      ],
      customer_details: {
        first_name: input.customer.fullName,
        email: input.customer.email,
        phone: input.customer.phoneNumber ?? undefined,
      },
      expiry: {
        unit: "minutes",
        duration: 15,
      },
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`[midtrans] Snap error (${response.status}):`, errorText);
    throw new ClientError("Gateway pembayaran sedang bermasalah. Silakan coba lagi.", 502);
  }

  const data = (await response.json()) as {
    token?: string;
    redirect_url?: string;
  };

  return {
    gateway: "midtrans",
    token: data.token ?? null,
    redirectUrl: data.redirect_url ?? null,
    expiresAt,
  };
}

export interface MidtransStatus {
  order_id: string;
  transaction_status: string;
  fraud_status?: string | null;
  transaction_id?: string | null;
  payment_type?: string | null;
  settlement_time?: string | null;
  gross_amount?: string | null;
}

/** Midtrans' own record of an order, fetched with our server key; null if Midtrans has no such order. */
export async function fetchMidtransStatus(orderId: string): Promise<MidtransStatus | null> {
  const { statusBase, serverKey } = getMidtransConfig();
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi.");
  }
  const response = await fetch(`${statusBase}/v2/${encodeURIComponent(orderId)}/status`, {
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
    },
    cache: "no-store",
  });

  if (!response.ok && response.status !== 404) {
    console.error(`[midtrans] status error (${response.status}):`, await response.text());
    throw new Error("Gagal mengecek status transaksi ke Midtrans.");
  }
  const data = (await response.json()) as Partial<MidtransStatus> & { status_code?: string };
  // Unknown orders come back as status_code "404" with no transaction_status.
  if (data.status_code === "404" || !data.order_id || !data.transaction_status) {
    return null;
  }
  return data as MidtransStatus;
}

/** Voids a pending order at Midtrans. False when Midtrans refuses (settled, expired, or a method that cannot be voided). */
export async function cancelMidtransOrder(orderId: string): Promise<boolean> {
  const { statusBase, serverKey } = getMidtransConfig();
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi.");
  }
  const response = await fetch(`${statusBase}/v2/${encodeURIComponent(orderId)}/cancel`, {
    method: "POST",
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    headers: {
      Accept: "application/json",
      Authorization: `Basic ${Buffer.from(`${serverKey}:`).toString("base64")}`,
    },
    cache: "no-store",
  });
  if (response.ok) return true;
  console.error(`[midtrans] cancel refused (${response.status}):`, await response.text());
  return false;
}
