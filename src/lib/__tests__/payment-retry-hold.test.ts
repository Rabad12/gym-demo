import { beforeEach, describe, expect, it, vi } from "vitest";

const PREVIOUS_HOLD = new Date(Date.now() + 5 * 60 * 1000);
const BOOKING_ID = "11111111-1111-4111-8111-111111111111";

const db = {
  trainerBooking: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  userMembership: { findFirst: vi.fn() },
  payment: { updateMany: vi.fn(), update: vi.fn() },
  $transaction: vi.fn(),
};
db.$transaction.mockImplementation((arg: unknown) =>
  typeof arg === "function" ? (arg as (tx: typeof db) => unknown)(db) : Promise.all(arg as unknown[])
);

const openPaymentFor = vi.fn();
const openCheckout = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => ({ id: "m1", fullName: "Budi", email: "b@example.id", phoneNumber: null, role: "MEMBER" })),
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/payment/checkout", () => ({
  openPaymentFor,
  openCheckout,
  publicPayment: (p: unknown) => p,
}));

const { POST } = await import("../../app/api/payments/retry/route");

const request = () =>
  new Request("http://localhost/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ referenceType: "TRAINER_BOOKING", referenceId: BOOKING_ID }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  const now = Date.now();
  db.trainerBooking.findFirst.mockResolvedValue({
    id: BOOKING_ID,
    memberId: "m1",
    status: "PENDING_PAYMENT",
    holdExpiresAt: PREVIOUS_HOLD,
    createdAt: new Date(now - 5 * 60 * 1000),
    sessionStart: new Date(now + 2 * 24 * 60 * 60 * 1000),
    sessionEnd: new Date(now + 2 * 24 * 60 * 60 * 1000 + 60 * 60 * 1000),
    snapshotHourlyRate: 150000,
    trainer: { user: { fullName: "Rizky" } },
  });
  openPaymentFor.mockResolvedValue({
    payment: { id: "p1", orderId: "TRB-1", amount: 150000, status: "UNPAID", checkoutUrl: null, expiresAt: new Date() },
    reused: false,
  });
  db.trainerBooking.update.mockResolvedValue({});
  db.payment.updateMany.mockResolvedValue({ count: 1 });
});

describe("POST /api/payments/retry when Midtrans fails", () => {
  it("marks the new payment FAILED only while it is still UNPAID, and gives the booking its old hold back", async () => {
    openCheckout.mockImplementation(async (opts: { onFailed: () => Promise<unknown> }) => {
      await opts.onFailed();
      throw new Error("gateway down");
    });

    await POST(request());

    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: "p1", status: "UNPAID" },
      data: { status: "FAILED" },
    });
    // Only while still waiting: a cancelled booking's empty hold marks a cancel by a person.
    expect(db.trainerBooking.updateMany).toHaveBeenCalledWith({
      where: { id: BOOKING_ID, status: "PENDING_PAYMENT" },
      data: { holdExpiresAt: PREVIOUS_HOLD },
    });
  });
});
