import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  user: { findUnique: vi.fn(), update: vi.fn() },
  userMembership: { findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  attendance: { create: vi.fn() },
  trainerBooking: { findUnique: vi.fn(), update: vi.fn(), findMany: vi.fn() },
  trainerProfile: { findUnique: vi.fn(), findMany: vi.fn() },
  trainerSchedule: { deleteMany: vi.fn(), createMany: vi.fn() },
  trainerTimeOff: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
  payment: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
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

const checkIn = (await import("@/app/api/attendances/check-in/route")).POST;
const patchBooking = (await import("@/app/api/bookings/[id]/route")).PATCH;
const scheduleRoute = await import("@/app/api/trainers/schedule/route");
const putSchedule = scheduleRoute.PUT;
const postTimeOff = scheduleRoute.POST;
const deleteTimeOff = (scheduleRoute as { DELETE?: (req: Request) => Promise<Response> }).DELETE!;
const bulkSchedule = (await import("@/app/api/trainers/schedule/bulk/route")).PUT;
const retry = (await import("@/app/api/payments/retry/route")).POST;

const json = (body: unknown) =>
  new Request("http://test", { method: "POST", body: JSON.stringify(body) });
const DAY = 86_400_000;

beforeEach(() => {
  vi.clearAllMocks();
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

describe("booking cancel permissions", () => {
  it("does not let a member cancel a paid booking", async () => {
    db.trainerBooking.findUnique.mockResolvedValue({
      memberId: actor.id,
      status: "CONFIRMED",
      trainer: { userId: "trainer-user" },
    });
    const res = await patchBooking(json({ status: "CANCELLED" }), {
      params: Promise.resolve({ id: "booking-1" }),
    });
    expect(res.status).toBe(403);
    expect(db.trainerBooking.update).not.toHaveBeenCalled();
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
