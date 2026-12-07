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

export class MidtransAdapter implements PaymentGatewayAdapter {
  async createCheckout(
    input: CreateGatewayCheckoutInput
  ): Promise<CreateGatewayCheckoutResult> {
    const serverKey = process.env.MIDTRANS_SERVER_KEY;
    const isProd = process.env.MIDTRANS_IS_PRODUCTION === "true";
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    // Fallback gracefully in local dev when Midtrans sandbox credentials are not configured yet.
    if (!serverKey) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("MIDTRANS_SERVER_KEY wajib dikonfigurasi di produksi.");
      }
      return {
        gateway: "mock",
        token: `mock-snap-${input.orderId}`,
        redirectUrl: null,
        expiresAt,
      };
    }

    const endpoint = isProd
      ? "https://app.midtrans.com/snap/v1/transactions"
      : "https://app.sandbox.midtrans.com/snap/v1/transactions";

    const auth = Buffer.from(`${serverKey}:`).toString("base64");
    const response = await fetch(endpoint, {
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
