import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  trainerBooking: { findUnique: vi.fn(), updateMany: vi.fn() },
  payment: { updateMany: vi.fn() },
  $transaction: vi.fn(),
};
db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));

const member = { id: "m1", role: "MEMBER" };
const closeOpenBookingPayments = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => member),
  AuthError: class AuthError extends Error {},
}));
vi.mock("@/lib/payment/cancel-online", () => ({ closeOpenBookingPayments }));

const { PATCH } = await import("../../app/api/bookings/[id]/route");

const ctx = { params: Promise.resolve({ id: "b1" }) };
const cancelRequest = () =>
  new Request("http://localhost/test", { method: "PATCH", body: JSON.stringify({ status: "CANCELLED" }) });

const inTwoDays = () => new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  db.trainerBooking.updateMany.mockResolvedValue({ count: 1 });
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  closeOpenBookingPayments.mockResolvedValue(undefined);
});

describe("member cancels a booking", () => {
  it("voids the Midtrans order before the cancel, then expires the unpaid payment in the same transaction", async () => {
    db.trainerBooking.findUnique.mockResolvedValue({
      id: "b1",
      memberId: "m1",
      status: "PENDING_PAYMENT",
      sessionStart: inTwoDays(),
      sessionEnd: new Date(inTwoDays().getTime() + 60 * 60 * 1000),
      trainer: { userId: "t-user" },
    });

    const res = await PATCH(cancelRequest(), ctx);

    expect(res.status).toBe(200);
    expect(closeOpenBookingPayments).toHaveBeenCalledWith("b1", expect.any(Date));
    expect(closeOpenBookingPayments.mock.invocationCallOrder[0]).toBeLessThan(
      db.$transaction.mock.invocationCallOrder[0]
    );
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { trainerBookingId: "b1", status: "UNPAID" },
      data: { status: "EXPIRED" },
    });
  });

  it("leaves the gateway alone when the booking was already confirmed", async () => {
    db.trainerBooking.findUnique.mockResolvedValue({
      id: "b1",
      memberId: "m1",
      status: "CONFIRMED",
      sessionStart: inTwoDays(),
      sessionEnd: new Date(inTwoDays().getTime() + 60 * 60 * 1000),
      trainer: { userId: "t-user" },
    });

    const res = await PATCH(cancelRequest(), ctx);

    expect(res.status).toBe(200);
    expect(closeOpenBookingPayments).not.toHaveBeenCalled();
    expect(db.payment.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "EXPIRED" } })
    );
  });
});
