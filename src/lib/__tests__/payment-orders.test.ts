import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { update: vi.fn() },
  membershipPlan: { findUnique: vi.fn() },
  userMembership: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  payment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  trainerBooking: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  // Runs an interactive transaction on the same mock, or a batch of queries.
  $transaction: vi.fn((arg: unknown) =>
    typeof arg === "function"
      ? (arg as (tx: typeof db) => unknown)(db)
      : Promise.all(arg as Promise<unknown>[])
  ),
};
const requireUser = vi.fn();
const createMidtransCheckout = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ requireUser, AuthError: class AuthError extends Error {} }));
vi.mock("@/lib/payment/midtrans", () => ({ createMidtransCheckout }));

const membershipCheckout = (await import("@/app/api/memberships/checkout/route")).POST;
const retry = (await import("@/app/api/payments/retry/route")).POST;
const cron = (await import("@/app/api/cron/expire/route")).GET;

const MEMBER = { id: "user-1", fullName: "Sukiman", email: "s@x.id", phoneNumber: null, role: "MEMBER" };
const PLAN_ID = "8b6c0d1e-1111-4222-8333-444455556666";
const BOOKING_ID = "9c7d1e2f-2222-4333-8444-555566667777";
const MIN = 60_000;

const json = (body: unknown) => new Request("http://test", { method: "POST", body: JSON.stringify(body) });
// An order row as the database holds it.
const order = (over: Record<string, unknown> = {}) => ({
  id: "pay-1",
  orderId: "MEM-1",
  amount: 300000,
  status: "UNPAID",
  checkoutUrl: null,
  createdAt: new Date(),
  expiresAt: new Date(Date.now() + 15 * MIN),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  requireUser.mockResolvedValue(MEMBER);
  db.membershipPlan.findUnique.mockResolvedValue({ id: PLAN_ID, name: "Bulanan", price: 300000, isActive: true });
  db.userMembership.findFirst.mockResolvedValue(null);
  db.userMembership.create.mockResolvedValue({ id: "m-1", snapshotPrice: 300000 });
  db.userMembership.update.mockResolvedValue({});
  db.payment.findFirst.mockResolvedValue(null);
  db.payment.create.mockResolvedValue(order());
  db.payment.update.mockResolvedValue({});
  db.user.update.mockResolvedValue({});
  for (const model of [db.userMembership, db.payment, db.trainerBooking]) {
    model.updateMany.mockResolvedValue({ count: 0 });
  }
  createMidtransCheckout.mockResolvedValue({
    gateway: "midtrans",
    token: "tok",
    redirectUrl: "https://pay.example/new",
    expiresAt: new Date(),
  });
});

describe("membership checkout", () => {
  it("a second click reopens the order that is still open", async () => {
    db.userMembership.findFirst.mockResolvedValue({ id: "m-1", snapshotPrice: 300000 });
    db.payment.findFirst.mockResolvedValue(order({ checkoutUrl: "https://pay.example/old" }));

    const res = await membershipCheckout(json({ planId: PLAN_ID }));

    expect((await res.json()).checkout.redirectUrl).toBe("https://pay.example/old");
    expect(db.userMembership.create).not.toHaveBeenCalled();
    expect(db.payment.create).not.toHaveBeenCalled();
    expect(createMidtransCheckout).not.toHaveBeenCalled();
  });

  it("the first click locks the member, then creates one membership and one order", async () => {
    const res = await membershipCheckout(json({ planId: PLAN_ID }));

    expect(res.status).toBe(201);
    expect(db.userMembership.create).toHaveBeenCalledOnce();
    expect(db.payment.create).toHaveBeenCalledOnce();
    expect(createMidtransCheckout).toHaveBeenCalledOnce();
    expect(db.user.update.mock.invocationCallOrder[0]).toBeLessThan(
      db.userMembership.findFirst.mock.invocationCallOrder[0]
    );
  });

  it("asks the member to wait while the order from the first click is still being prepared", async () => {
    db.userMembership.findFirst.mockResolvedValue({ id: "m-1", snapshotPrice: 300000 });
    db.payment.findFirst.mockResolvedValue(order());

    const res = await membershipCheckout(json({ planId: PLAN_ID }));

    expect(res.status).toBe(409);
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("refuses an online order while a cash request is open, even after the preparing window", async () => {
    db.userMembership.findFirst.mockResolvedValue({ id: "m-1", snapshotPrice: 300000 });
    db.payment.findFirst.mockResolvedValue(
      order({ paymentMethod: "CASH", createdAt: new Date(Date.now() - MIN) })
    );

    const res = await membershipCheckout(json({ planId: PLAN_ID }));

    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("tunai");
    expect(db.payment.create).not.toHaveBeenCalled();
  });

  it("cancels the new order and answers 502 when Midtrans times out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    createMidtransCheckout.mockRejectedValue(new Error("The operation was aborted due to timeout"));

    const res = await membershipCheckout(json({ planId: PLAN_ID }));

    expect(res.status).toBe(502);
    expect(db.userMembership.updateMany).toHaveBeenCalledWith({
      where: { id: "m-1", status: "PENDING" },
      data: { status: "CANCELLED" },
    });
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: "pay-1", status: "UNPAID" },
      data: { status: "FAILED" },
    });
  });
});

describe("payment retry for a trainer booking", () => {
  it("a new payment gives a recent booking's hold a fresh 15 minutes", async () => {
    const now = Date.now();
    db.trainerBooking.findFirst.mockResolvedValue({
      status: "PENDING_PAYMENT",
      createdAt: new Date(now - 5 * MIN),
      holdExpiresAt: new Date(now + 5 * MIN),
      sessionStart: new Date(now + 86_400_000),
      sessionEnd: new Date(now + 86_400_000 + 60 * MIN),
      snapshotHourlyRate: 300000,
      trainer: { user: { fullName: "Trainer A" } },
    });

    const res = await retry(json({ referenceType: "TRAINER_BOOKING", referenceId: BOOKING_ID }));

    expect(res.status).toBe(201);
    const newHold: Date = db.trainerBooking.update.mock.calls[0][0].data.holdExpiresAt;
    expect(newHold.getTime() - now).toBeGreaterThan(14 * MIN);
  });
});

describe("cron expiry", () => {
  beforeEach(() => {
    process.env.CRON_SECRET = "s3cret";
  });
  afterEach(() => {
    delete process.env.CRON_SECRET;
  });

  it("refuses a call without the secret and changes nothing", async () => {
    const res = await cron(new Request("http://test"));

    expect(res.status).toBe(401);
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("refuses to run open in production when CRON_SECRET is missing", async () => {
    delete process.env.CRON_SECRET;
    vi.stubEnv("NODE_ENV", "production");
    try {
      const res = await cron(new Request("http://test"));
      expect(res.status).toBe(500);
      expect(db.payment.updateMany).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("leaves a pending membership alone while any of its payments is still open, cash or online", async () => {
    await cron(new Request("http://test", { headers: { authorization: "Bearer s3cret" } }));

    const pending = db.userMembership.updateMany.mock.calls.find(([arg]) => arg.where.status === "PENDING")![0];
    expect(pending.where.payments).toEqual({
      none: { status: "UNPAID", expiresAt: { gt: expect.any(Date) } },
    });
  });

  it("expires only unpaid orders whose payment window has passed", async () => {
    const res = await cron(new Request("http://test", { headers: { authorization: "Bearer s3cret" } }));

    expect(res.status).toBe(200);
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { status: "UNPAID", expiresAt: { lte: expect.any(Date) } },
      data: { status: "EXPIRED" },
    });
  });
});
