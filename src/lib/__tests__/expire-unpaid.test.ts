import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  userMembership: { updateMany: vi.fn() },
  trainerBooking: { updateMany: vi.fn() },
  payment: { updateMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ prisma: db }));

const { expireUnpaidOrders } = await import("../payment/expire");
const NOW = new Date("2026-12-17T07:40:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  for (const model of Object.values(db)) model.updateMany.mockResolvedValue({ count: 1 });
});

describe("expireUnpaidOrders", () => {
  it("cancels one member's orders that were not paid within 15 minutes, and nobody else's", async () => {
    await expireUnpaidOrders(NOW, "user-1");

    expect(db.trainerBooking.updateMany).toHaveBeenCalledWith({
      where: { memberId: "user-1", status: "PENDING_PAYMENT", holdExpiresAt: { lte: NOW } },
      data: { status: "CANCELLED" },
    });
    expect(db.userMembership.updateMany).toHaveBeenCalledWith({
      where: {
        userId: "user-1",
        status: "PENDING",
        createdAt: { lte: new Date("2026-12-17T07:25:00Z") },
        payments: { none: { status: "UNPAID", expiresAt: { gt: NOW } } },
      },
      data: { status: "CANCELLED" },
    });
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { userId: "user-1", status: "UNPAID", expiresAt: { lte: NOW } },
      data: { status: "EXPIRED" },
    });
  });
});
