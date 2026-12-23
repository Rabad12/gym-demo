import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  payment: { findFirst: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  userMembership: { updateMany: vi.fn() },
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
};
const syncPaymentFromGateway = vi.fn();
const cancelMidtransOrder = vi.fn();
const getMidtransConfig = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/payment/sync", () => ({ syncPaymentFromGateway }));
vi.mock("@/lib/payment/midtrans", () => ({ cancelMidtransOrder, getMidtransConfig }));

const { cancelOnlinePayment, closeOpenBookingPayments } = await import("../payment/cancel-online");

const NOW = new Date("2026-12-17T07:40:00Z");
const PAYMENT_ID = "9c7d1e2f-2222-4333-8444-555566667777";

beforeEach(() => {
  vi.clearAllMocks();
  getMidtransConfig.mockReturnValue({ serverKey: "SB-test-key" });
  db.payment.findFirst.mockResolvedValue({
    orderId: "MEM-1",
    paymentMethod: null,
    status: "UNPAID",
    expiresAt: new Date("2026-12-17T07:55:00Z"),
    userMembershipId: "mem-1",
  });
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  db.userMembership.updateMany.mockResolvedValue({ count: 1 });
  syncPaymentFromGateway.mockResolvedValue({ handled: true, alreadyProcessed: false, paymentId: "p1", status: "UNPAID" });
  cancelMidtransOrder.mockResolvedValue(true);
});

describe("cancelOnlinePayment", () => {
  it("cancels without calling Midtrans when Snap closed before a method was chosen (no order there)", async () => {
    syncPaymentFromGateway.mockResolvedValue(null);

    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(cancelMidtransOrder).not.toHaveBeenCalled();
    expect(db.payment.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: "EXPIRED" } }));
  });

  it("checks the gateway, voids the order there, then marks it EXPIRED and cancels the membership", async () => {
    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(syncPaymentFromGateway).toHaveBeenCalledWith("MEM-1");
    expect(cancelMidtransOrder).toHaveBeenCalledWith("MEM-1");
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: PAYMENT_ID, userId: "user-1", status: "UNPAID", expiresAt: { gt: NOW } },
      data: { status: "EXPIRED" },
    });
    expect(db.userMembership.updateMany).toHaveBeenCalledWith({
      where: {
        id: "mem-1",
        userId: "user-1",
        status: "PENDING",
        payments: { none: { status: "UNPAID", expiresAt: { gt: NOW } } },
      },
      data: { status: "CANCELLED" },
    });
    const sync = syncPaymentFromGateway.mock.invocationCallOrder[0];
    const cancel = cancelMidtransOrder.mock.invocationCallOrder[0];
    const update = db.payment.updateMany.mock.invocationCallOrder[0];
    expect(sync).toBeLessThan(cancel);
    expect(cancel).toBeLessThan(update);
  });

  it("cancels a PENDING membership whose online payment already expired without calling Midtrans", async () => {
    db.payment.findFirst.mockResolvedValue({
      orderId: "MEM-OLD",
      paymentMethod: null,
      status: "EXPIRED",
      expiresAt: new Date("2026-12-17T07:00:00Z"),
      userMembershipId: "mem-old",
    });

    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(syncPaymentFromGateway).not.toHaveBeenCalled();
    expect(cancelMidtransOrder).not.toHaveBeenCalled();
    expect(db.payment.updateMany).not.toHaveBeenCalled();
    expect(db.userMembership.updateMany).toHaveBeenCalledWith({
      where: {
        id: "mem-old",
        userId: "user-1",
        status: "PENDING",
        payments: { none: { status: "UNPAID", expiresAt: { gt: NOW } } },
      },
      data: { status: "CANCELLED" },
    });
  });

  it("cancels when the payment window passed but the row still says UNPAID", async () => {
    db.payment.findFirst.mockResolvedValue({
      orderId: "MEM-1",
      paymentMethod: null,
      status: "UNPAID",
      expiresAt: new Date("2026-12-17T07:00:00Z"),
      userMembershipId: "mem-1",
    });

    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(cancelMidtransOrder).not.toHaveBeenCalled();
    expect(db.userMembership.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "CANCELLED" } })
    );
  });

  it("keeps the order open when Midtrans refuses to void it", async () => {
    cancelMidtransOrder.mockResolvedValue(false);

    await expect(cancelOnlinePayment("user-1", PAYMENT_ID, NOW)).rejects.toMatchObject({ status: 409 });
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("skips the gateway in mock mode, where there is no order at Midtrans", async () => {
    getMidtransConfig.mockReturnValue({ serverKey: "" });

    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(syncPaymentFromGateway).not.toHaveBeenCalled();
    expect(cancelMidtransOrder).not.toHaveBeenCalled();
    expect(db.payment.updateMany).toHaveBeenCalled();
  });

  it("refuses a cash request, which this endpoint must never touch", async () => {
    db.payment.findFirst.mockResolvedValue({ orderId: "MEM-2", paymentMethod: "CASH" });

    await expect(cancelOnlinePayment("user-1", PAYMENT_ID, NOW)).rejects.toMatchObject({ status: 404 });
    expect(syncPaymentFromGateway).not.toHaveBeenCalled();
    expect(cancelMidtransOrder).not.toHaveBeenCalled();
    expect(db.payment.updateMany).not.toHaveBeenCalled();
  });

  it("returns 404 when the payment is not the member's", async () => {
    db.payment.findFirst.mockResolvedValue(null);

    await expect(cancelOnlinePayment("user-1", PAYMENT_ID, NOW)).rejects.toMatchObject({ status: 404 });
  });

  it("returns 409 when the order was already settled or expired locally", async () => {
    db.payment.updateMany.mockResolvedValue({ count: 0 });

    await expect(cancelOnlinePayment("user-1", PAYMENT_ID, NOW)).rejects.toMatchObject({ status: 409 });
  });
});

describe("closeOpenBookingPayments", () => {
  const BOOKING_ID = "b1b2c3d4-0000-4000-8000-000000000001";

  beforeEach(() => {
    db.payment.findMany.mockResolvedValue([{ orderId: "TRB-1" }]);
    db.payment.findUnique.mockResolvedValue({ status: "UNPAID" });
    syncPaymentFromGateway.mockResolvedValue({ handled: true, alreadyProcessed: false, paymentId: "p1", status: "UNPAID" });
  });

  it("syncs each open order, then voids it at Midtrans before the booking is cancelled", async () => {
    await closeOpenBookingPayments(BOOKING_ID, NOW);

    expect(db.payment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { trainerBookingId: BOOKING_ID, status: "UNPAID", expiresAt: { gt: NOW } },
      })
    );
    expect(syncPaymentFromGateway).toHaveBeenCalledWith("TRB-1");
    expect(cancelMidtransOrder).toHaveBeenCalledWith("TRB-1");
    expect(syncPaymentFromGateway.mock.invocationCallOrder[0]).toBeLessThan(
      cancelMidtransOrder.mock.invocationCallOrder[0]
    );
  });

  it("refuses the cancel when Midtrans will not void the order", async () => {
    cancelMidtransOrder.mockResolvedValue(false);

    await expect(closeOpenBookingPayments(BOOKING_ID, NOW)).rejects.toMatchObject({ status: 409 });
  });

  it("does not void an order that was paid while it was being checked", async () => {
    db.payment.findUnique.mockResolvedValue({ status: "PAID" });

    await closeOpenBookingPayments(BOOKING_ID, NOW);

    expect(cancelMidtransOrder).not.toHaveBeenCalled();
  });

  it("skips an order that Midtrans does not know", async () => {
    syncPaymentFromGateway.mockResolvedValue(null);

    await closeOpenBookingPayments(BOOKING_ID, NOW);

    expect(cancelMidtransOrder).not.toHaveBeenCalled();
  });

  it("does nothing in mock mode, where there is no order at Midtrans", async () => {
    getMidtransConfig.mockReturnValue({ serverKey: "" });

    await closeOpenBookingPayments(BOOKING_ID, NOW);

    expect(db.payment.findMany).not.toHaveBeenCalled();
    expect(cancelMidtransOrder).not.toHaveBeenCalled();
  });
});
