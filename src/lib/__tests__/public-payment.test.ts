import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { publicPayment } = await import("../payment/checkout");

describe("publicPayment", () => {
  it("returns only the fields the browser reads, never gateway payloads or keys", () => {
    const row = {
      id: "p1",
      orderId: "MEM-1",
      userId: "u1",
      amount: "150000.00",
      status: "UNPAID",
      expiresAt: new Date("2026-12-17T08:00:00Z"),
      idempotencyKey: "secret-key",
      rawPayload: { transaction_id: "t-1" },
      checkoutUrl: "https://app.sandbox.midtrans.com/snap/v4/redirection/tok",
    };

    expect(publicPayment(row as unknown as Parameters<typeof publicPayment>[0])).toEqual({
      id: "p1",
      orderId: "MEM-1",
      amount: 150000,
      status: "UNPAID",
      expiresAt: new Date("2026-12-17T08:00:00Z"),
    });
  });
});
