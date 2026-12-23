import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { update: vi.fn() },
  membershipPlan: { findUnique: vi.fn() },
  userMembership: { findFirst: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  payment: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
};
const actor = { id: "user-1", role: "MEMBER" };
const processPaymentWebhook = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/payment/webhook", () => ({ processPaymentWebhook }));
vi.mock("@/lib/payment/midtrans", () => ({ createMidtransCheckout: vi.fn() }));
vi.mock("@/lib/auth", () => {
  class AuthError extends Error {
    constructor(message: string, public status = 401) {
      super(message);
    }
  }
  return {
    AuthError,
    requireUser: async () => actor,
    requireRole: async (roles: string[]) => {
      if (!roles.includes(actor.role)) throw new AuthError("forbidden", 403);
      return actor;
    },
  };
});

const requestRoute = (await import("@/app/api/memberships/cash/route")).POST;
const cancelRoute = (await import("@/app/api/memberships/cash/[paymentId]/route")).DELETE;
const confirmRoute = (await import("@/app/api/admin/cash-payments/[paymentId]/confirm/route")).POST;
const rejectRoute = (await import("@/app/api/admin/cash-payments/[paymentId]/cancel/route")).POST;
const { listOpenCashRequests } = await import("../payment/cash");

const MEMBERSHIP_ID = "8b6c0d1e-1111-4222-8333-444455556666";
const PLAN_ID = "8b6c0d1e-1111-4222-8333-444455557777";
const PAYMENT_ID = "9c7d1e2f-2222-4333-8444-555566667777";
const MIN = 60_000;

const req = (body?: unknown) =>
  new Request("http://test", { method: "POST", body: body ? JSON.stringify(body) : undefined });
const ctx = { params: Promise.resolve({ paymentId: PAYMENT_ID }) };
const cashPayment = (over: Record<string, unknown> = {}) => ({
  id: PAYMENT_ID,
  orderId: "MEM-1",
  amount: 300000,
  status: "UNPAID",
  paymentMethod: "CASH",
  expiresAt: new Date(Date.now() + 10 * MIN),
  userMembershipId: MEMBERSHIP_ID,
  userMembership: { id: MEMBERSHIP_ID, status: "PENDING" },
  user: { deletedAt: null },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  actor.role = "MEMBER";
  db.membershipPlan.findUnique.mockResolvedValue({ id: PLAN_ID, price: 300000, isActive: true });
  db.userMembership.findFirst.mockResolvedValue({ id: MEMBERSHIP_ID, snapshotPrice: 300000 });
  db.userMembership.create.mockResolvedValue({ id: MEMBERSHIP_ID, snapshotPrice: 300000 });
  db.userMembership.updateMany.mockResolvedValue({ count: 1 });
  db.payment.findFirst.mockResolvedValue(null);
  db.payment.findUnique.mockResolvedValue(cashPayment());
  db.payment.create.mockResolvedValue(cashPayment());
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  processPaymentWebhook.mockResolvedValue({ handled: true, alreadyProcessed: false, paymentId: PAYMENT_ID, status: "PAID" });
});

describe("member asks to pay cash", () => {
  it("creates a cash payment for the stored price that expires in 15 minutes", async () => {
    const before = Date.now();
    const res = await requestRoute(req({ userMembershipId: MEMBERSHIP_ID }));

    expect(res.status).toBe(201);
    const { data } = db.payment.create.mock.calls[0][0];
    expect(data).toMatchObject({ amount: 300000, status: "UNPAID", paymentMethod: "CASH", userMembershipId: MEMBERSHIP_ID });
    expect(data.expiresAt.getTime() - before).toBeGreaterThanOrEqual(15 * MIN);
    expect(data.expiresAt.getTime() - before).toBeLessThan(16 * MIN);
  });

  it("works straight from a plan, without an online order first", async () => {
    db.userMembership.findFirst.mockResolvedValueOnce(null);

    const res = await requestRoute(req({ planId: PLAN_ID }));

    expect(res.status).toBe(201);
    expect(db.userMembership.create).toHaveBeenCalledOnce();
    expect(db.payment.create).toHaveBeenCalledOnce();
  });

  it("a second click returns the same open request", async () => {
    db.payment.findFirst.mockResolvedValue(cashPayment());

    const res = await requestRoute(req({ userMembershipId: MEMBERSHIP_ID }));

    expect((await res.json()).payment.id).toBe(PAYMENT_ID);
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("is refused while an online payment is open", async () => {
    db.payment.findFirst.mockResolvedValue(cashPayment({ paymentMethod: null }));

    const res = await requestRoute(req({ userMembershipId: MEMBERSHIP_ID }));

    expect(res.status).toBe(409);
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("is refused for a membership that is not the member's own pending one", async () => {
    db.userMembership.findFirst.mockResolvedValue(null);

    const res = await requestRoute(req({ userMembershipId: MEMBERSHIP_ID }));

    expect(res.status).toBe(404);
    expect(db.userMembership.findFirst.mock.calls[0][0].where).toEqual({
      id: MEMBERSHIP_ID,
      userId: "user-1",
      status: "PENDING",
    });
  });

  it("is refused for a plan that is no longer sold", async () => {
    db.membershipPlan.findUnique.mockResolvedValue({ id: PLAN_ID, isActive: false });
    expect((await requestRoute(req({ planId: PLAN_ID }))).status).toBe(404);
  });

  it("cancelling expires only their own open request and keeps the membership pending", async () => {
    const res = await cancelRoute(req(), ctx);

    expect(res.status).toBe(200);
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: PAYMENT_ID, userId: "user-1", paymentMethod: "CASH", status: "UNPAID" },
      data: { status: "EXPIRED" },
    });
    expect(db.userMembership.updateMany).not.toHaveBeenCalled();

    db.payment.updateMany.mockResolvedValue({ count: 0 });
    expect((await cancelRoute(req(), ctx)).status).toBe(404);
  });
});

describe("admin handles a cash request", () => {
  beforeEach(() => {
    actor.role = "ADMIN";
  });

  it("members cannot confirm or reject", async () => {
    actor.role = "MEMBER";
    expect((await confirmRoute(req(), ctx)).status).toBe(403);
    expect((await rejectRoute(req(), ctx)).status).toBe(403);
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("confirming sends a paid event with the stored amount and who took the money", async () => {
    const res = await confirmRoute(req(), ctx);

    expect(await res.json()).toEqual({ status: "PAID" });
    expect(processPaymentWebhook).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: "MEM-1",
        paymentMethod: "CASH",
        mappedStatus: "PAID",
        grossAmount: 300000,
        rawPayload: expect.objectContaining({ source: "cash", confirmedBy: "user-1" }),
      }),
      { requireUnpaid: true }
    );
  });

  it.each([
    ["past its 15 minutes", { expiresAt: new Date(Date.now() - MIN) }],
    ["no longer unpaid", { status: "EXPIRED" }],
    ["an online payment", { paymentMethod: "qris" }],
    ["for a membership that is already active", { userMembership: { status: "ACTIVE" } }],
    ["from an account that was deleted", { user: { deletedAt: new Date() } }],
  ])("refuses a request that is %s", async (_, over) => {
    db.payment.findUnique.mockResolvedValue(cashPayment(over));

    expect((await confirmRoute(req(), ctx)).status).toBe(409);
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("does not let an admin accept their own cash request", async () => {
    db.payment.findUnique.mockResolvedValue(cashPayment({ userId: "user-1" }));
    expect((await confirmRoute(req(), ctx)).status).toBe(403);
    expect(processPaymentWebhook).not.toHaveBeenCalled();
  });

  it("refuses a second confirm", async () => {
    processPaymentWebhook.mockResolvedValue({ alreadyProcessed: true, status: "PAID" });
    expect((await confirmRoute(req(), ctx)).status).toBe(409);
  });

  it("says so when the payment ended up needing a refund", async () => {
    processPaymentWebhook.mockResolvedValue({ alreadyProcessed: false, status: "REFUND_NEEDED" });
    const res = await confirmRoute(req(), ctx);

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("refund");
  });

  it("rejecting expires the payment and cancels the pending membership", async () => {
    const res = await rejectRoute(req(), ctx);

    expect(res.status).toBe(200);
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: PAYMENT_ID, paymentMethod: "CASH", status: "UNPAID" },
      data: { status: "EXPIRED" },
    });
    expect(db.userMembership.updateMany).toHaveBeenCalledWith({
      where: { status: "PENDING", payments: { some: { id: PAYMENT_ID } } },
      data: { status: "CANCELLED" },
    });
  });

  it("refuses to reject a request that was just confirmed", async () => {
    db.payment.updateMany.mockResolvedValue({ count: 0 });

    expect((await rejectRoute(req(), ctx)).status).toBe(409);
    expect(db.userMembership.updateMany).not.toHaveBeenCalled();
  });

  it("lists only open requests for pending memberships, oldest first", async () => {
    const now = new Date();
    db.payment.findMany.mockResolvedValue([]);
    await listOpenCashRequests(now);

    expect(db.payment.findMany.mock.calls[0][0]).toMatchObject({
      where: { paymentMethod: "CASH", status: "UNPAID", expiresAt: { gt: now }, userMembership: { status: "PENDING" }, user: { deletedAt: null } },
      orderBy: { createdAt: "asc" },
    });
  });
});
