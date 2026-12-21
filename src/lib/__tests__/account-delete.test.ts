import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  userMembership: { count: vi.fn() },
  trainerBooking: { count: vi.fn() },
  payment: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn() },
  user: { update: vi.fn() },
};
const removeSupabaseLogin = vi.fn(async () => {});
const processPaymentWebhook = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "u1", role: "MEMBER" })),
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/account", () => ({
  removeSupabaseLogin,
  deletedEmail: (id: string) => `deleted-${id}@deleted.invalid`,
}));
vi.mock("@/lib/payment/webhook", () => ({ processPaymentWebhook }));

const { DELETE } = await import("../../app/api/auth/me/route");
const { confirmCash, listOpenCashRequests } = await import("../payment/cash");

const NOW = new Date();
const LATER = new Date(Date.now() + 10 * 60 * 1000);

beforeEach(() => {
  vi.clearAllMocks();
  db.userMembership.count.mockResolvedValue(0);
  db.trainerBooking.count.mockResolvedValue(0);
  db.payment.count.mockResolvedValue(0);
  db.user.update.mockResolvedValue({});
});

describe("DELETE /api/auth/me", () => {
  it("refuses while a membership is still active", async () => {
    db.userMembership.count.mockResolvedValue(1);

    const res = await DELETE();

    expect(res.status).toBe(409);
    expect(removeSupabaseLogin).not.toHaveBeenCalled();
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it("refuses while a session is still ahead", async () => {
    db.trainerBooking.count.mockResolvedValue(1);

    const res = await DELETE();

    expect(res.status).toBe(409);
    expect(removeSupabaseLogin).not.toHaveBeenCalled();
  });

  it("refuses while a payment is still open", async () => {
    db.payment.count.mockResolvedValue(1);

    const res = await DELETE();

    expect(res.status).toBe(409);
    expect(removeSupabaseLogin).not.toHaveBeenCalled();
  });

  it("deletes the account when nothing is in progress", async () => {
    const res = await DELETE();

    expect(res.status).toBe(200);
    expect(removeSupabaseLogin).toHaveBeenCalledWith("u1");
    expect(db.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ deletedAt: expect.any(Date) }) })
    );
  });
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
