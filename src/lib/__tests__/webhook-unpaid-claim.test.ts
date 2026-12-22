import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = {
  payment: { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
  user: { update: vi.fn() },
  userMembership: { findFirst: vi.fn(), update: vi.fn() },
  trainerBooking: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
};
const db = { $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };

vi.mock("@/lib/prisma", () => ({ prisma: db }));

const { processPaymentWebhook } = await import("../payment/webhook");

const NOW = new Date();
const event = {
  orderId: "CSH-1",
  gatewayTransactionId: null,
  paymentMethod: "CASH",
  mappedStatus: "PAID" as const,
  grossAmount: 150000,
  paidAt: NOW,
  rawPayload: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  tx.payment.findUnique.mockResolvedValue({
    id: "p1",
    userId: "u1",
    status: "UNPAID",
    amount: "150000",
    referenceType: "MEMBERSHIP",
    userMembership: { id: "m1", status: "PENDING", plan: { durationDays: 30 } },
    trainerBooking: null,
    paymentGatewayId: null,
    paymentMethod: "CASH",
    paidAt: null,
  });
  tx.payment.updateMany.mockResolvedValue({ count: 1 });
  tx.user.update.mockResolvedValue({});
  tx.userMembership.findFirst.mockResolvedValue(null);
  tx.userMembership.update.mockResolvedValue({});
});

describe("processPaymentWebhook with requireUnpaid (cash confirmation)", () => {
  it("claims the payment only while it is still UNPAID and not yet expired at write time", async () => {
    await processPaymentWebhook(event, { requireUnpaid: true });

    expect(tx.payment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "p1", status: "UNPAID", expiresAt: { gt: expect.any(Date) } },
      })
    );
  });
});
