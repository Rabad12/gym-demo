import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = {
  payment: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  user: { update: vi.fn() },
  userMembership: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  trainerBooking: { findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  trainerSchedule: { findMany: vi.fn() },
  trainerTimeOff: { findFirst: vi.fn() },
};

vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) },
}));

const { processPaymentWebhook } = await import("../payment/webhook");

const paidEvent = {
  orderId: "TRB-1",
  gatewayTransactionId: "gw-1",
  paymentMethod: "qris",
  mappedStatus: "PAID" as const,
  paidAt: new Date(),
  rawPayload: {},
  grossAmount: 350000,
};

function bookingPayment(status: string) {
  return {
    id: "pay-1",
    userId: "user-1",
    amount: 350000,
    status: "UNPAID",
    referenceType: "TRAINER_BOOKING",
    userMembership: null,
    trainerBooking: {
      id: "booking-1",
      trainerId: "trainer-1",
      memberId: "user-1",
      status,
      // Set when the hold ran out on its own; cleared when the member cancelled.
      holdExpiresAt: new Date(Date.now() - 60_000),
      sessionStart: new Date(Date.now() + 86_400_000),
      sessionEnd: new Date(Date.now() + 90_000_000),
    },
  };
}

describe("processPaymentWebhook (PRD Epic 4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    tx.payment.update.mockResolvedValue({ id: "pay-1", status: "PAID" });
    tx.payment.updateMany.mockResolvedValue({ count: 1 });
    tx.trainerSchedule.findMany.mockResolvedValue(
      [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: "00:00", endTime: "23:59" }))
    );
    tx.trainerTimeOff.findFirst.mockResolvedValue(null);
  });

  it("revives a cancelled booking when its late payment arrives and the slot is free", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("CANCELLED"));
    tx.trainerBooking.findFirst.mockResolvedValue(null);

    await processPaymentWebhook(paidEvent);

    expect(tx.trainerBooking.update).toHaveBeenCalledWith({
      where: { id: "booking-1" },
      data: { status: "CONFIRMED", holdExpiresAt: null },
    });
  });

  it("keeps a cancelled booking cancelled and flags a refund when the slot was taken", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("CANCELLED"));
    tx.trainerBooking.findFirst.mockResolvedValue({ id: "other-booking" });

    await processPaymentWebhook(paidEvent);

    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
    expect(tx.payment.update).toHaveBeenCalledWith({ where: { id: "pay-1" }, data: { status: "REFUND_NEEDED" } });
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("REFUND NEEDED")
    );
  });

  it("refunds instead of reviving a booking the trainer cancelled", async () => {
    const payment = bookingPayment("CANCELLED");
    tx.payment.findUnique.mockResolvedValue({
      ...payment,
      trainerBooking: { ...payment.trainerBooking, cancelReason: "Sakit" },
    });
    tx.trainerBooking.findFirst.mockResolvedValue(null);

    await processPaymentWebhook(paidEvent);

    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
    expect(tx.payment.update).toHaveBeenCalledWith({ where: { id: "pay-1" }, data: { status: "REFUND_NEEDED" } });
  });

  it("refunds instead of reviving a booking the member cancelled", async () => {
    const payment = bookingPayment("CANCELLED");
    tx.payment.findUnique.mockResolvedValue({
      ...payment,
      trainerBooking: { ...payment.trainerBooking, holdExpiresAt: null },
    });
    tx.trainerBooking.findFirst.mockResolvedValue(null);

    await processPaymentWebhook(paidEvent);

    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
    expect(tx.payment.update).toHaveBeenCalledWith({ where: { id: "pay-1" }, data: { status: "REFUND_NEEDED" } });
  });

  it("looks for clashes with the member's other sessions too before reviving", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("CANCELLED"));
    tx.trainerBooking.findFirst.mockResolvedValue(null);

    await processPaymentWebhook(paidEvent);

    expect(tx.trainerBooking.findFirst.mock.calls[0][0].where.OR).toEqual([
      { trainerId: "trainer-1" },
      { memberId: "user-1" },
    ]);
  });

  it("does not reset dates when a second payment arrives for an active membership", async () => {
    tx.payment.findUnique.mockResolvedValue({
      id: "pay-2",
      userId: "user-1",
      amount: 350000,
      status: "UNPAID",
      referenceType: "MEMBERSHIP",
      trainerBooking: null,
      userMembership: { id: "mem-1", status: "ACTIVE", plan: { durationDays: 30 } },
    });

    await processPaymentWebhook({ ...paidEvent, orderId: "MEM-2" });

    expect(tx.userMembership.update).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("REFUND NEEDED")
    );
  });

  it("does nothing when another copy of the notification already claimed the payment", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("PENDING_PAYMENT"));
    tx.payment.updateMany.mockResolvedValue({ count: 0 });

    const result = await processPaymentWebhook(paidEvent);

    expect(result.alreadyProcessed).toBe(true);
    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
  });

  it("flags a refund and gives nothing when the amount paid differs from the price", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("PENDING_PAYMENT"));
    tx.trainerBooking.findFirst.mockResolvedValue(null);

    await processPaymentWebhook({ ...paidEvent, grossAmount: 1000 });

    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
    expect(tx.payment.update).toHaveBeenCalledWith({ where: { id: "pay-1" }, data: { status: "REFUND_NEEDED" } });
  });

  it("locks the member before reading their active memberships, so two payments cannot stack on one end date", async () => {
    tx.payment.findUnique.mockResolvedValue({
      id: "pay-1",
      userId: "user-1",
      amount: 350000,
      status: "UNPAID",
      referenceType: "MEMBERSHIP",
      userMembership: { id: "m-1", status: "PENDING", plan: { durationDays: 30 } },
      trainerBooking: null,
    });
    tx.userMembership.findFirst.mockResolvedValue(null);

    await processPaymentWebhook({ ...paidEvent, orderId: "MEM-1" });

    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "user-1" }, data: expect.any(Object) });
    expect(tx.user.update.mock.invocationCallOrder[0]).toBeLessThan(
      tx.userMembership.findFirst.mock.invocationCallOrder[0]
    );
  });

  it.each(["PAID", "REFUNDED"])("ignores a repeated notification for a %s payment", async (status) => {
    tx.payment.findUnique.mockResolvedValue({ ...bookingPayment("CONFIRMED"), status });

    const result = await processPaymentWebhook(paidEvent);

    expect(result.alreadyProcessed).toBe(true);
    expect(tx.payment.update).not.toHaveBeenCalled();
  });

  it("ends the membership and an upcoming session when Midtrans took all the money back", async () => {
    tx.payment.findUnique.mockResolvedValue({
      ...bookingPayment("CONFIRMED"),
      status: "PAID",
      userMembership: { id: "m-1" },
    });
    const result = await processPaymentWebhook({ ...paidEvent, mappedStatus: "REFUNDED", reversed: true });

    expect(result.status).toBe("REFUNDED");
    expect(tx.userMembership.updateMany).toHaveBeenCalledWith({
      where: { id: "m-1", status: "ACTIVE" },
      data: { status: "CANCELLED" },
    });
    expect(tx.trainerBooking.updateMany.mock.calls[0][0].where).toMatchObject({ id: "booking-1", status: "CONFIRMED" });
  });

  it("keeps access after a partial refund", async () => {
    tx.payment.findUnique.mockResolvedValue({ ...bookingPayment("CONFIRMED"), status: "PAID", userMembership: { id: "m-1" } });
    await processPaymentWebhook({ ...paidEvent, reversed: true });

    expect(tx.payment.updateMany.mock.calls[0][0].data.status).toBe("PAID");
    expect(tx.userMembership.updateMany).not.toHaveBeenCalled();
    expect(tx.trainerBooking.updateMany).not.toHaveBeenCalled();
  });

  it("gives the duration that was ordered, not the plan's current one", async () => {
    tx.payment.findUnique.mockResolvedValue({
      ...bookingPayment("X"),
      referenceType: "MEMBERSHIP",
      trainerBooking: null,
      userMembership: { id: "m-1", status: "PENDING", snapshotDurationDays: 30, plan: { durationDays: 365 } },
    });
    tx.userMembership.findFirst.mockResolvedValue(null);
    await processPaymentWebhook(paidEvent);

    const { startDate, endDate } = tx.userMembership.update.mock.calls[0][0].data;
    expect(Math.round((endDate - startDate) / 86_400_000)).toBe(30);
  });

  it("refuses a cash confirm when the payment expired or the membership was cancelled in a race", async () => {
    tx.payment.findUnique.mockResolvedValue({
      id: "pay-cash",
      userId: "user-1",
      amount: 350000,
      status: "EXPIRED",
      referenceType: "MEMBERSHIP",
      trainerBooking: null,
      userMembership: { id: "m-1", status: "CANCELLED", plan: { durationDays: 30 } },
    });
    const expired = await processPaymentWebhook(paidEvent, { requireUnpaid: true });
    expect(expired.alreadyProcessed).toBe(true);
    expect(tx.payment.updateMany).not.toHaveBeenCalled();

    tx.payment.findUnique.mockResolvedValue({
      id: "pay-cash",
      userId: "user-1",
      amount: 350000,
      status: "UNPAID",
      referenceType: "MEMBERSHIP",
      trainerBooking: null,
      userMembership: { id: "m-1", status: "CANCELLED", plan: { durationDays: 30 } },
    });
    await expect(processPaymentWebhook(paidEvent, { requireUnpaid: true })).rejects.toMatchObject({ status: 409 });
    expect(tx.userMembership.update).not.toHaveBeenCalled();
  });

  it("locks the member and checks time off/hours before reviving a cancelled booking", async () => {
    tx.payment.findUnique.mockResolvedValue(bookingPayment("CANCELLED"));
    tx.trainerBooking.findFirst.mockResolvedValue(null);
    tx.trainerTimeOff.findFirst.mockResolvedValue({ id: "off-1" });

    const result = await processPaymentWebhook(paidEvent);

    expect(tx.user.update.mock.invocationCallOrder[0]).toBeLessThan(
      tx.trainerBooking.findFirst.mock.invocationCallOrder[0]
    );
    expect(tx.trainerBooking.update).not.toHaveBeenCalled();
    expect(result.status).toBe("REFUND_NEEDED");
  });
});
