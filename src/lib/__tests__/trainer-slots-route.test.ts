import { beforeEach, describe, expect, it, vi } from "vitest";

const db = {
  trainerProfile: { findUnique: vi.fn() },
  trainerTimeOff: { findMany: vi.fn() },
  trainerBooking: { findMany: vi.fn() },
};

vi.mock("@/lib/prisma", () => ({ prisma: db }));

const { GET } = await import("../../app/api/trainers/[id]/slots/route");

const ctx = { params: Promise.resolve({ id: "t1" }) };
const slots = (date: string) => GET(new Request(`http://localhost/api/trainers/t1/slots?date=${date}`), ctx);

beforeEach(() => {
  vi.clearAllMocks();
  db.trainerProfile.findUnique.mockResolvedValue({ id: "t1", isAvailable: true, schedules: [] });
  db.trainerTimeOff.findMany.mockResolvedValue([]);
  db.trainerBooking.findMany.mockResolvedValue([]);
});

describe("GET /api/trainers/[id]/slots", () => {
  it("answers 400 for a date that is not YYYY-MM-DD", async () => {
    expect((await slots("22-12-2026")).status).toBe(400);
  });

  it("looks up time-offs up to the next WIB midnight, so the last minute of the day is covered", async () => {
    await slots("2026-12-22");

    const where = db.trainerTimeOff.findMany.mock.calls[0][0].where;
    // 2026-12-22 00:00 WIB is 2026-12-21 17:00 UTC; the next midnight WIB is 2026-12-22 17:00 UTC.
    expect(where.startAt.lt.toISOString()).toBe("2026-12-22T17:00:00.000Z");
  });
});
