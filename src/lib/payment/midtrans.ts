import crypto from "crypto";
import type { PaymentStatus } from "@prisma/client";
import type {
  CreateGatewayCheckoutInput,
  CreateGatewayCheckoutResult,
  PaymentGatewayAdapter,
} from "./types";

export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  serverKey: string;
}): boolean {
  const payload = `${params.orderId}${params.statusCode}${params.grossAmount}${params.serverKey}`;
  const expected = crypto.createHash("sha512").update(payload).digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(params.signatureKey.toLowerCase(), "utf8");

  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function mapMidtransTransactionStatus(
  transactionStatus: string,
  fraudStatus?: string | null
): PaymentStatus {
  const status = transactionStatus.toLowerCase();
  const fraud = fraudStatus?.toLowerCase();

  if (status === "capture") {
    return fraud === "challenge" ? "UNPAID" : "PAID";
  }
  if (status === "settlement") {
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

export type MidtransMode = "sandbox" | "production" | "mock";

export interface MidtransConfig {
  mode: MidtransMode;
  endpoint: string;
  serverKey: string | null;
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
    return { mode: "mock", endpoint: "", serverKey: null };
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
  };
}

export class MidtransAdapter implements PaymentGatewayAdapter {
  async createCheckout(
    input: CreateGatewayCheckoutInput
  ): Promise<CreateGatewayCheckoutResult> {
    const config = getMidtransConfig();
    const serverKey = config.serverKey;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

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
      throw new Error(
        `Midtrans Snap error (${response.status}): ${errorText}`
      );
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
}

export const midtransAdapter = new MidtransAdapter();
