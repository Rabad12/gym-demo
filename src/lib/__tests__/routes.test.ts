import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  userMembership: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  attendance: { create: vi.fn() },
  trainerBooking: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  trainerProfile: { findUnique: vi.fn(), findMany: vi.fn() },
  trainerSchedule: { deleteMany: vi.fn(), createMany: vi.fn() },
  trainerTimeOff: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  payment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(db)),
};
const actor = { id: "actor-1", role: "MEMBER", fullName: "Sukiman", email: "s@x.id", phoneNumber: null };
const todayCheckIn = vi.fn();
const createMidtransCheckout = vi.fn();

vi.mock("@/lib/prisma", () => ({ prisma: db }));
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
vi.mock("@/lib/qr", () => ({
  verifyAttendanceQrToken: async () => ({ ok: true, payload: { sub: "member-1", jti: "jti-1" } }),
}));
vi.mock("@/lib/attendance", () => ({ findTodayCheckIn: todayCheckIn }));
vi.mock("@/lib/payment/midtrans", () => ({ createMidtransCheckout }));
const closeOpenBookingPayments = vi.fn();
vi.mock("@/lib/payment/cancel-online", () => ({ closeOpenBookingPayments }));

const checkIn = (await import("@/app/api/attendances/check-in/route")).POST;
const patchBooking = (await import("@/app/api/bookings/[id]/route")).PATCH;
const scheduleRoute = await import("@/app/api/trainers/schedule/route");
const putSchedule = scheduleRoute.PUT;
const postTimeOff = scheduleRoute.POST;
const deleteTimeOff = (scheduleRoute as { DELETE?: (req: Request) => Promise<Response> }).DELETE!;
const bulkSchedule = (await import("@/app/api/trainers/schedule/bulk/route")).PUT;
const retry = (await import("@/app/api/payments/retry/route")).POST;
const { manualCode } = await import("@/lib/qr-code");
const createBooking = (await import("@/app/api/bookings/route")).POST;
const { getJakartaDayOfWeek, getTodayJakartaDateStr, parseJakartaDateTime } = await import("@/lib/timezone");

const json = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });
const DAY = 86_400_000;

beforeEach(() => {
  vi.clearAllMocks();
  actor.id = "actor-1";
  actor.role = "MEMBER";
  db.user.findUnique.mockResolvedValue({ id: "member-1", fullName: "Fauzan", deletedAt: null });
  todayCheckIn.mockResolvedValue(null);
  db.attendance.create.mockResolvedValue({ id: "att-1" });
});

describe("check-in rules", () => {
  beforeEach(() => {
    actor.role = "ADMIN";
  });

  it("refuses a second check-in on the same WIB day", async () => {
    todayCheckIn.mockResolvedValue({ checkInTime: new Date() });
    const res = await checkIn(json({ token: "token-123456" }));
    expect(res.status).toBe(409);
    expect((await res.json()).reason).toBe("ALREADY_CHECKED_IN");
    expect(db.attendance.create).not.toHaveBeenCalled();
  });

  it("refuses a QR that was already used", async () => {
    db.userMembership.findMany.mockResolvedValue([
      { status: "ACTIVE", startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY), plan: {} },
    ]);
    db.attendance.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "test" })
    );
    const res = await checkIn(json({ token: "token-123456" }));
    expect(res.status).toBe(409);
    expect((await res.json()).reason).toBe("QR_REPLAYED");
  });

  it("records an expired membership as DENIED", async () => {
    db.userMembership.findMany.mockResolvedValue([
      { status: "ACTIVE", startDate: new Date(Date.now() - 40 * DAY), endDate: new Date(Date.now() - DAY), plan: {} },
    ]);
    const res = await checkIn(json({ token: "token-123456" }));
    expect(res.status).toBe(403);
    expect((await res.json()).reason).toBe("MEMBERSHIP_EXPIRED");
    expect(db.attendance.create.mock.calls[0][0].data.status).toBe("DENIED");
  });
});

describe("check-in with a typed code", () => {
  beforeEach(() => {
    actor.role = "ADMIN";
  });

  it("finds the member behind the code, and uses the code itself as the one-time id", async () => {
    const code = manualCode("member-1");
    db.userMembership.findMany.mockResolvedValue([
      { userId: "member-1", status: "ACTIVE", startDate: new Date(Date.now() - DAY), endDate: new Date(Date.now() + DAY), plan: {} },
    ]);
    const res = await checkIn(json({ token: ` ${code.toLowerCase()} ` }));
    expect(res.status).toBe(200);
    expect(db.attendance.create.mock.calls[0][0].data.qrJti).toBe(`code:${code}`);
  });
});

describe("booking cancel rules", () => {
  const HOUR = 3_600_000;
  const cancel = (body: object = {}) =>
    patchBooking(json({ status: "CANCELLED", ...body }), { params: Promise.resolve({ id: "booking-1" }) });
  const booking = (hoursAhead: number, over: object = {}) =>
    db.trainerBooking.findUnique.mockResolvedValue({
      id: "booking-1",
      memberId: "member-1",
      status: "CONFIRMED",
      sessionStart: new Date(Date.now() + hoursAhead * HOUR),
      trainer: { userId: "trainer-user" },
      ...over,
    });
  const refunded = () => db.payment.updateMany.mock.calls.length > 0;

  beforeEach(() => {
    actor.id = "member-1";
    db.trainerBooking.updateMany.mockResolvedValue({ count: 1 });
    db.payment.updateMany.mockResolvedValue({ count: 1 });
  });

  it("refunds a member who cancels 12 hours or more before", async () => {
    booking(13);
    const res = await cancel();
    expect(res.status).toBe(200);
    expect((await res.json()).refund).toBe(true);
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { trainerBookingId: "booking-1", status: "PAID" },
      data: { status: "REFUND_NEEDED" },
    });
  });

  it("cancels without refund when the member is late, also for an admin's own booking", async () => {
    for (const role of ["MEMBER", "ADMIN"]) {
      actor.role = role;
      booking(11);
      const res = await cancel({ reason: "sakit" });
      expect(res.status).toBe(200);
      expect((await res.json()).refund).toBe(false);
      expect(refunded()).toBe(false);
      expect(db.trainerBooking.updateMany.mock.calls.at(-1)![0].data).toEqual({ status: "CANCELLED", cancelledById: "member-1" });
    }
  });

  it("refuses a member or trainer cancelling after the session started", async () => {
    booking(-0.5);
    expect((await cancel()).status).toBe(400);
    actor.id = "trainer-user";
    expect((await cancel({ reason: "sakit" })).status).toBe(400);
    expect(db.trainerBooking.updateMany).not.toHaveBeenCalled();
  });

  it("makes a trainer give a reason, then always refunds", async () => {
    actor.id = "trainer-user";
    booking(1);
    expect((await cancel()).status).toBe(400);
    expect((await cancel({ reason: "   " })).status).toBe(400);
    const res = await cancel({ reason: " Sakit " });
    expect((await res.json()).refund).toBe(true);
    expect(refunded()).toBe(true);
    expect(db.trainerBooking.updateMany).toHaveBeenCalledWith({
      where: { id: "booking-1", status: "CONFIRMED" },
      data: { status: "CANCELLED", cancelledById: "trainer-user", cancelReason: "Sakit" },
    });
  });

  it("lets the trainer or an admin complete a session only after it ended", async () => {
    const complete = () =>
      patchBooking(json({ status: "COMPLETED" }), { params: Promise.resolve({ id: "booking-1" }) });
    for (const [id, role] of [["trainer-user", "TRAINER"], ["admin-1", "ADMIN"]]) {
      Object.assign(actor, { id, role });
      booking(-0.5, { sessionEnd: new Date(Date.now() + 0.5 * HOUR) });
      expect((await complete()).status).toBe(400);
      expect(db.trainerBooking.updateMany).not.toHaveBeenCalled();
      booking(-1, { sessionEnd: new Date(Date.now() - 1000) });
      expect((await complete()).status).toBe(200);
      db.trainerBooking.updateMany.mockClear();
    }
  });

  it("stops without refund when the booking changed in between or was already cancelled", async () => {
    booking(13);
    db.trainerBooking.updateMany.mockResolvedValue({ count: 0 });
    expect((await cancel()).status).toBe(409);
    booking(13, { status: "CANCELLED" });
    expect((await cancel()).status).toBe(400);
    expect(refunded()).toBe(false);
  });

  it("closes an unpaid booking's Midtrans orders and marks the cancel as the member's own", async () => {
    booking(13, { status: "PENDING_PAYMENT" });
    const res = await cancel();
    expect(res.status).toBe(200);
    expect(closeOpenBookingPayments).toHaveBeenCalledWith("booking-1", expect.any(Date));
    expect(db.trainerBooking.updateMany).toHaveBeenCalledWith({
      where: { id: "booking-1", status: "PENDING_PAYMENT" },
      data: { status: "CANCELLED", cancelledById: "member-1", holdExpiresAt: null },
    });
    expect(db.payment.updateMany).toHaveBeenCalledWith({
      where: { trainerBookingId: "booking-1", status: "UNPAID" },
      data: { status: "EXPIRED" },
    });
    expect(closeOpenBookingPayments.mock.invocationCallOrder[0]).toBeLessThan(
      db.trainerBooking.updateMany.mock.invocationCallOrder[0]
    );
  });

  it("refuses someone who is neither member, trainer nor admin", async () => {
    actor.id = "stranger";
    booking(13);
    expect((await cancel()).status).toBe(403);
  });
});

describe("booking create", () => {
  const TRAINER = "11111111-1111-4111-8111-111111111111";
  const day = getTodayJakartaDateStr(new Date(Date.now() + 2 * DAY));
  const body = {
    trainerId: TRAINER,
    sessionStart: parseJakartaDateTime(day, "10:00").toISOString(),
    sessionEnd: parseJakartaDateTime(day, "11:00").toISOString(),
  };

  beforeEach(() => {
    actor.id = "member-1";
    db.userMembership.findFirst.mockResolvedValue({ id: "m-1" });
    db.trainerProfile.findUnique.mockResolvedValue({
      id: TRAINER,
      userId: "trainer-user",
      isAvailable: true,
      hourlyRate: 100000,
      user: { fullName: "Budi" },
      schedules: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, startTime: "06:00", endTime: "22:00" })),
      timeOffs: [],
    });
  });

  it("refuses someone without a membership that is active right now", async () => {
    db.userMembership.findFirst.mockResolvedValue(null);
    const res = await createBooking(json(body));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("membership aktif");
    expect(db.trainerBooking.create).not.toHaveBeenCalled();
    expect(db.userMembership.findFirst.mock.calls[0][0].where).toEqual({
      userId: "member-1",
      status: "ACTIVE",
      startDate: { lte: expect.any(Date) },
      endDate: { gte: expect.any(Date) },
    });
  });

  it("refuses a member who already has a session at that time, with any trainer", async () => {
    db.trainerBooking.findFirst.mockResolvedValue({ trainer: { user: { fullName: "Andi" } } });
    const res = await createBooking(json(body));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Andi");
    expect(db.trainerBooking.create).not.toHaveBeenCalled();
    const where = db.trainerBooking.findFirst.mock.calls[0][0].where;
    expect(where.memberId).toBe("member-1");
    expect(where.trainerId).toBeUndefined();
    expect(JSON.stringify(where)).toContain("holdExpiresAt");
    // Locked first, so two tabs booking at once are checked one after the other.
    expect(db.user.update.mock.invocationCallOrder[0]).toBeLessThan(db.trainerBooking.findFirst.mock.invocationCallOrder[0]);
  });

  it("refuses a fourth unpaid session, so one member cannot hold every slot for free", async () => {
    db.trainerBooking.findFirst.mockResolvedValue(null);
    db.trainerBooking.count.mockResolvedValue(3);
    const res = await createBooking(json(body));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("belum dibayar");
    expect(db.trainerBooking.create).not.toHaveBeenCalled();
    expect(db.trainerBooking.count.mock.calls[0][0].where).toEqual({
      memberId: "member-1",
      status: "PENDING_PAYMENT",
      holdExpiresAt: { gt: expect.any(Date) },
    });
  });

  it("refuses more holds after six unpaid sessions in 24 hours, even when they were cancelled", async () => {
    db.trainerBooking.findFirst.mockResolvedValue(null);
    db.trainerBooking.count.mockResolvedValueOnce(0).mockResolvedValueOnce(6);
    expect((await createBooking(json(body))).status).toBe(429);
    expect(db.trainerBooking.create).not.toHaveBeenCalled();
    const { where } = db.trainerBooking.count.mock.calls[1][0];
    expect(where.status).toBeUndefined();
    expect(where.payments.none.status.in).toEqual(["PAID", "REFUND_NEEDED", "REFUNDED", "FAILED"]);
  });
});

describe("trainer schedule", () => {
  const TRAINER = "11111111-1111-4111-8111-111111111111";
  const OFF = "22222222-2222-4222-8222-222222222222";
  const del = () => deleteTimeOff(new Request(`http://test?timeOffId=${OFF}`, { method: "DELETE" }));
  const timeOff = { trainerId: TRAINER, startAt: "2026-12-20T01:00:00.000Z", endAt: "2026-12-20T10:00:00.000Z" };

  beforeEach(() => {
    actor.role = "ADMIN";
    db.trainerProfile.findUnique.mockResolvedValue({ id: TRAINER });
    db.trainerBooking.findMany.mockResolvedValue([]);
  });

  it("refuses a trainer editing schedules or time off", async () => {
    actor.role = "TRAINER";
    expect((await putSchedule(json({ trainerId: TRAINER, schedules: [] }))).status).toBe(403);
    expect((await postTimeOff(json(timeOff))).status).toBe(403);
    expect((await del()).status).toBe(403);
  });

  it("requires trainerId", async () => {
    expect((await putSchedule(json({ schedules: [] }))).status).toBe(400);
  });

  it("rejects time off that overlaps a paid or held session", async () => {
    db.trainerBooking.findMany.mockResolvedValue([
      { sessionStart: new Date("2026-12-20T03:00:00Z"), member: { fullName: "Sukiman" } },
    ]);
    const res = await postTimeOff(json(timeOff));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Sukiman");
    expect(db.trainerTimeOff.create).not.toHaveBeenCalled();
    expect(JSON.stringify(db.trainerBooking.findMany.mock.calls[0][0].where)).toContain("PENDING_PAYMENT");
  });

  it("deletes a time off, 404 when missing", async () => {
    db.trainerTimeOff.findUnique.mockResolvedValueOnce({ id: OFF }).mockResolvedValueOnce(null);
    expect((await del()).status).toBe(200);
    expect((await del()).status).toBe(404);
  });

  it("rejects overlapping windows on the same day", async () => {
    const res = await putSchedule(
      json({
        trainerId: TRAINER,
        schedules: [
          { dayOfWeek: 1, startTime: "08:00", endTime: "12:00" },
          { dayOfWeek: 1, startTime: "10:00", endTime: "14:00" },
        ],
      })
    );
    expect(res.status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("refuses new hours that leave a paid or held session outside them", async () => {
    const day = getTodayJakartaDateStr(new Date(Date.now() + 7 * DAY));
    const dow = getJakartaDayOfWeek(day);
    db.trainerBooking.findMany.mockResolvedValue([
      {
        trainerId: TRAINER,
        sessionStart: parseJakartaDateTime(day, "09:00"),
        sessionEnd: parseJakartaDateTime(day, "10:00"),
        member: { fullName: "Sukiman" },
      },
    ]);
    const put = (startTime: string) =>
      putSchedule(json({ trainerId: TRAINER, schedules: [{ dayOfWeek: dow, startTime, endTime: "17:00" }] }));

    const res = await put("13:00");
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("Sukiman");
    expect(db.$transaction).not.toHaveBeenCalled();
    const where = db.trainerBooking.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(where)).toContain("holdExpiresAt");
    expect(where.sessionEnd.gt).toBeInstanceOf(Date);

    expect((await put("08:00")).status).toBe(200);
  });

  it("accepts back-to-back windows", async () => {
    const res = await putSchedule(
      json({
        trainerId: TRAINER,
        schedules: [
          { dayOfWeek: 1, startTime: "08:00", endTime: "10:00" },
          { dayOfWeek: 1, startTime: "10:00", endTime: "12:00" },
        ],
      })
    );
    expect(res.status).toBe(200);
  });
});

describe("bulk trainer schedule", () => {
  const A = "11111111-1111-4111-8111-111111111111";
  const B = "33333333-3333-4333-8333-333333333333";
  const win = (dayOfWeek: number, startTime: string, endTime: string) => ({ dayOfWeek, startTime, endTime });

  beforeEach(() => {
    actor.role = "ADMIN";
    db.trainerProfile.findMany.mockResolvedValue([{ id: A }, { id: B }]);
    db.trainerBooking.findMany.mockResolvedValue([]);
  });

  it("refuses the whole batch when one trainer would lose a booked session", async () => {
    const day = getTodayJakartaDateStr(new Date(Date.now() + 7 * DAY));
    db.trainerBooking.findMany.mockResolvedValue([
      { trainerId: B, sessionStart: parseJakartaDateTime(day, "09:00"), sessionEnd: parseJakartaDateTime(day, "10:00"), member: { fullName: "Sukiman" } },
    ]);
    const res = await bulkSchedule(
      json({ trainers: [{ trainerId: A, schedules: [] }, { trainerId: B, schedules: [] }] })
    );
    expect(res.status).toBe(409);
    expect(db.trainerSchedule.deleteMany).not.toHaveBeenCalled();
  });

  it("refuses a trainer", async () => {
    actor.role = "TRAINER";
    const res = await bulkSchedule(json({ trainers: [{ trainerId: A, schedules: [] }] }));
    expect(res.status).toBe(403);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("saves nothing when one trainer's windows overlap", async () => {
    const res = await bulkSchedule(
      json({
        trainers: [
          { trainerId: A, schedules: [win(1, "08:00", "17:00")] },
          { trainerId: B, schedules: [win(2, "08:00", "12:00"), win(2, "10:00", "14:00")] },
        ],
      })
    );
    expect(res.status).toBe(400);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.trainerSchedule.createMany).not.toHaveBeenCalled();
  });

  it("refuses the whole batch when a trainer id does not exist", async () => {
    db.trainerProfile.findMany.mockResolvedValue([{ id: A }]);
    const res = await bulkSchedule(
      json({
        trainers: [
          { trainerId: A, schedules: [win(1, "08:00", "17:00")] },
          { trainerId: B, schedules: [win(1, "08:00", "17:00")] },
        ],
      })
    );
    expect(res.status).toBe(404);
    expect(db.trainerSchedule.deleteMany).not.toHaveBeenCalled();
  });

  it("replaces every listed trainer's hours in one transaction", async () => {
    const res = await bulkSchedule(
      json({
        trainers: [
          { trainerId: A, schedules: [win(1, "08:00", "17:00"), win(2, "08:00", "17:00")] },
          { trainerId: B, schedules: [win(6, "07:00", "13:00")] },
        ],
      })
    );
    expect(res.status).toBe(200);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.trainerSchedule.deleteMany.mock.calls[0][0].where.trainerId.in).toEqual([A, B]);
    expect(db.trainerSchedule.createMany.mock.calls[0][0].data).toHaveLength(3);
  });
});

describe("payment retry", () => {
  const MIN = 60_000;
  const BOOKING_ID = "8b6c0d1e-1111-4222-8333-444455556666";
  const pendingBooking = (createdMinutesAgo: number) =>
    db.trainerBooking.findFirst.mockResolvedValue({
      id: BOOKING_ID,
      status: "PENDING_PAYMENT",
      createdAt: new Date(Date.now() - createdMinutesAgo * MIN),
      holdExpiresAt: new Date(Date.now() + 2 * MIN),
      sessionStart: new Date(Date.now() + DAY),
      sessionEnd: new Date(Date.now() + DAY + 60 * MIN),
      snapshotHourlyRate: 100000,
      trainer: { user: { fullName: "Budi" } },
    });
  const retryBooking = () => retry(json({ referenceType: "TRAINER_BOOKING", referenceId: BOOKING_ID }));

  it("does not stretch the hold when it only reopens the same payment page", async () => {
    pendingBooking(13);
    db.payment.findFirst.mockResolvedValue({ orderId: "TRB-1", checkoutUrl: "https://pay.example/TRB-1", expiresAt: new Date(Date.now() + 2 * MIN) });
    await retryBooking();
    expect(db.trainerBooking.update).not.toHaveBeenCalled();
  });

  it("gives a new payment a fresh hold, but never past 30 minutes after booking", async () => {
    pendingBooking(20);
    db.payment.findFirst.mockResolvedValue(null);
    db.payment.create.mockResolvedValue({ id: "pay-2", orderId: "TRB-2", expiresAt: new Date(Date.now() + 15 * MIN) });
    createMidtransCheckout.mockResolvedValue({
      gateway: "midtrans",
      token: "tok-2",
      redirectUrl: "https://pay.example/TRB-2",
      expiresAt: new Date(Date.now() + 15 * MIN),
    });
    const res = await retryBooking();
    expect(res.status).toBe(201);
    const hold: Date = db.trainerBooking.update.mock.calls[0][0].data.holdExpiresAt;
    expect(Math.abs(hold.getTime() - (Date.now() + 10 * MIN))).toBeLessThan(2000);
    expect(db.payment.create.mock.invocationCallOrder[0]).toBeLessThan(db.trainerBooking.update.mock.invocationCallOrder[0]);
  });

  it("reopens the still-open payment page instead of creating a second order", async () => {
    db.userMembership.findFirst.mockResolvedValue({
      status: "PENDING",
      snapshotPrice: 300000,
      plan: { name: "Bulanan" },
    });
    db.payment.findFirst.mockResolvedValue({
      orderId: "MEM-1",
      checkoutUrl: "https://pay.example/MEM-1",
      expiresAt: new Date(Date.now() + 60_000),
    });
    const res = await retry(
      json({ referenceType: "MEMBERSHIP", referenceId: "8b6c0d1e-1111-4222-8333-444455556666" })
    );
    expect((await res.json()).checkout.redirectUrl).toBe("https://pay.example/MEM-1");
    expect(db.payment.create).not.toHaveBeenCalled();
    expect(createMidtransCheckout).not.toHaveBeenCalled();
  });
});
