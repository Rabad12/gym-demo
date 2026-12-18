import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  payment: { findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
};
const syncPaymentFromGateway = vi.fn();
const cancelMidtransOrder = vi.fn();
const getMidtransConfig = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/payment/sync", () => ({ syncPaymentFromGateway }));
vi.mock("@/lib/payment/midtrans", () => ({ cancelMidtransOrder, getMidtransConfig }));

const { cancelOnlinePayment, voidBookingOrders } = await import("../payment/cancel-online");

const NOW = new Date("2026-12-17T07:40:00Z");
const PAYMENT_ID = "9c7d1e2f-2222-4333-8444-555566667777";

beforeEach(() => {
  vi.clearAllMocks();
  getMidtransConfig.mockReturnValue({ serverKey: "SB-test-key" });
  db.payment.findFirst.mockResolvedValue({ orderId: "MEM-1", paymentMethod: null });
  db.payment.updateMany.mockResolvedValue({ count: 1 });
  syncPaymentFromGateway.mockResolvedValue(null);
  cancelMidtransOrder.mockResolvedValue(true);
});

describe("cancelOnlinePayment", () => {
  it("checks the gateway, voids the order there, then marks it EXPIRED in order", async () => {
    await cancelOnlinePayment("user-1", PAYMENT_ID, NOW);

    expect(syncPaymentFromGateway).toHaveBeenCalledWith("MEM-1");
    expect(cancelMidtransOrder).toHaveBeenCalledWith("MEM-1");
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { id: PAYMENT_ID, userId: "user-1", status: "UNPAID", expiresAt: { gt: NOW } },
      data: { status: "EXPIRED" },
    });
    const sync = syncPaymentFromGateway.mock.invocationCallOrder[0];
    const cancel = cancelMidtransOrder.mock.invocationCallOrder[0];
    const update = db.payment.updateMany.mock.invocationCallOrder[0];
    expect(sync).toBeLessThan(cancel);
    expect(cancel).toBeLessThan(update);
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

describe("voidBookingOrders", () => {
  it("checks then voids every unpaid order of the booking", async () => {
    db.payment.findMany.mockResolvedValue([{ orderId: "TRB-1" }, { orderId: "TRB-2" }]);

    await voidBookingOrders("booking-1");

    expect(db.payment.findMany.mock.calls[0][0].where).toEqual({ trainerBookingId: "booking-1", status: "UNPAID" });
    expect(syncPaymentFromGateway.mock.calls).toEqual([["TRB-1"], ["TRB-2"]]);
    expect(cancelMidtransOrder.mock.calls).toEqual([["TRB-1"], ["TRB-2"]]);
  });

  it("does not block the cancel when Midtrans fails or never saw the order", async () => {
    db.payment.findMany.mockResolvedValue([{ orderId: "TRB-1" }]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    syncPaymentFromGateway.mockRejectedValue(new Error("timeout"));

    await expect(voidBookingOrders("booking-1")).resolves.toBeUndefined();
  });

  it("skips the gateway in mock mode", async () => {
    getMidtransConfig.mockReturnValue({ serverKey: "" });

    await voidBookingOrders("booking-1");

    expect(db.payment.findMany).not.toHaveBeenCalled();
  });
});
