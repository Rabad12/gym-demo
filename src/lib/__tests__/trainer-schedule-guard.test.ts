import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  trainerBooking: { findMany: vi.fn() },
  trainerProfile: { findUnique: vi.fn(), findMany: vi.fn() },
  trainerSchedule: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(),
};

vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({
  requireRole: vi.fn(async () => ({ id: "a1", role: "ADMIN" })),
  AuthError: class AuthError extends Error {},
}));

const { fitsSchedule } = await import("../booking");
const { assertBookingsFitSchedules } = await import("../trainer-schedule");
const { PUT: putTrainerSchedule } = await import("../../app/api/trainers/schedule/route");
const { PUT: putBulkSchedule } = await import("../../app/api/trainers/schedule/bulk/route");

// 2026-12-22 is a Tuesday (dayOfWeek 2). 03:00Z is 10:00 WIB, so the session is 10:00-11:00 WIB.
const TUE_10 = new Date("2026-12-22T03:00:00Z");
const TUE_11 = new Date("2026-12-22T04:00:00Z");
const MORNING = [{ dayOfWeek: 2, startTime: "07:00", endTime: "13:00" }];
const AFTERNOON = [{ dayOfWeek: 2, startTime: "13:00", endTime: "20:00" }];
const WEDNESDAY_ONLY = [{ dayOfWeek: 3, startTime: "07:00", endTime: "20:00" }];

const TRAINER_ID = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-17T00:00:00Z");
const stranded = (trainerId = "t1") => ({
  trainerId,
  sessionStart: TUE_10,
  sessionEnd: TUE_11,
  member: { fullName: "Budi" },
});

beforeEach(() => {
  vi.clearAllMocks();
  db.$transaction.mockImplementation((fn: (tx: typeof db) => unknown) => fn(db));
  db.trainerBooking.findMany.mockResolvedValue([]);
  db.trainerProfile.findUnique.mockResolvedValue({ id: TRAINER_ID });
  db.trainerProfile.findMany.mockResolvedValue([{ id: TRAINER_ID }]);
});

describe("fitsSchedule", () => {
  it("accepts a session inside one of the trainer's windows", () => {
    expect(fitsSchedule(TUE_10, TUE_11, MORNING)).toBe(true);
  });

  it("rejects a session outside every window on that day", () => {
    expect(fitsSchedule(TUE_10, TUE_11, AFTERNOON)).toBe(false);
  });

  it("rejects a session on a day that has no window", () => {
    expect(fitsSchedule(TUE_10, TUE_11, WEDNESDAY_ONLY)).toBe(false);
  });
});

describe("assertBookingsFitSchedules", () => {
  it("refuses new hours that leave a confirmed session outside them, naming the member", async () => {
    db.trainerBooking.findMany.mockResolvedValue([stranded()]);

    await expect(
      assertBookingsFitSchedules([{ trainerId: "t1", schedules: AFTERNOON }], NOW)
    ).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Budi") });
  });

  it("refuses to clear all hours while sessions are still booked", async () => {
    db.trainerBooking.findMany.mockResolvedValue([stranded()]);

    await expect(assertBookingsFitSchedules([{ trainerId: "t1", schedules: [] }], NOW)).rejects.toMatchObject({
      status: 409,
    });
  });

  it("passes when every session still fits the new hours", async () => {
    db.trainerBooking.findMany.mockResolvedValue([stranded()]);

    await expect(assertBookingsFitSchedules([{ trainerId: "t1", schedules: MORNING }], NOW)).resolves.toBeUndefined();
  });

  it("only looks at confirmed sessions and live holds", async () => {
    await assertBookingsFitSchedules([{ trainerId: "t1", schedules: MORNING }], NOW);

    expect(db.trainerBooking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          trainerId: { in: ["t1"] },
          OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: expect.any(Object) }],
        }),
      })
    );
  });
});

describe("PUT /api/trainers/schedule", () => {
  const request = (schedules: typeof MORNING) =>
    new Request("http://localhost/test", {
      method: "PUT",
      body: JSON.stringify({ trainerId: TRAINER_ID, schedules }),
    });

  it("refuses to save hours that would strand a session, and writes nothing", async () => {
    db.trainerBooking.findMany.mockResolvedValue([stranded(TRAINER_ID)]);

    const res = await putTrainerSchedule(request(AFTERNOON));

    expect(res.status).toBe(409);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("saves hours when no session is stranded", async () => {
    const res = await putTrainerSchedule(request(MORNING));

    expect(res.status).toBe(200);
    expect(db.$transaction).toHaveBeenCalled();
  });
});

describe("PUT /api/trainers/schedule/bulk", () => {
  it("refuses the whole batch when one trainer's new hours strand a session", async () => {
    db.trainerBooking.findMany.mockResolvedValue([stranded(TRAINER_ID)]);

    const res = await putBulkSchedule(
      new Request("http://localhost/test", {
        method: "PUT",
        body: JSON.stringify({ trainers: [{ trainerId: TRAINER_ID, schedules: AFTERNOON }] }),
      })
    );

    expect(res.status).toBe(409);
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
