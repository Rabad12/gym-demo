import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  payment: { findUnique: vi.fn(), findMany: vi.fn() },
};
const processPaymentWebhook = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/payment/webhook", () => ({ processPaymentWebhook }));

const { confirmCash, listOpenCashRequests } = await import("../payment/cash");

const NOW = new Date();
const LATER = new Date(Date.now() + 10 * 60 * 1000);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cash requests from a deleted account", () => {
  it("admin cannot accept cash for an account that was deleted", async () => {
    db.payment.findUnique.mockResolvedValue({
      orderId: "MEM-1",
      amount: 150000,
      paymentMethod: "CASH",
      status: "UNPAID",
      expiresAt: LATER,
      userMembership: { status: "PENDING" },
      user: { deletedAt: NOW },
    });

    await expect(confirmCash({ paymentId: "p1", adminId: "a1", now: NOW })).rejects.toMatchObject({ status: 409 });
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("the open cash list leaves out deleted accounts", async () => {
    db.payment.findMany.mockResolvedValue([]);

    await listOpenCashRequests(NOW);

    expect(db.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ user: { deletedAt: null } }),
      })
    );
  });
});
