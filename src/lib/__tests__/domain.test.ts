import { describe, expect, it } from "vitest";
import {
  computeAvailableTrainerSlots,
  isRefundableCancel,
  validateBookingAgainstSchedule,
} from "../booking";
import {
  computeMembershipPeriod,
  isMembershipCurrentlyActive,
} from "../membership";
import { mapMidtransTransactionStatus } from "../payment/midtrans";
import { signAttendanceQrToken, verifyAttendanceQrToken } from "../qr";
import { getJakartaDayOfWeek, parseJakartaDateTime } from "../timezone";

describe("Membership stacking and real-time validity (PRD Epic 3)", () => {
  it("stacks renewal on top of active endDate instead of resetting from now", () => {
    const now = new Date("2026-05-01T10:00:00Z");
    const existingEnd = new Date("2026-05-15T10:00:00Z");

    const period = computeMembershipPeriod({
      existingActiveEndDate: existingEnd,
      durationDays: 30,
      now,
    });

    expect(period.startDate.toISOString()).toBe(existingEnd.toISOString());
    expect(period.endDate.toISOString()).toBe("2026-06-14T10:00:00.000Z");
  });

  it("starts from now when previous membership is already expired", () => {
    const now = new Date("2026-05-20T10:00:00Z");
    const expiredEnd = new Date("2026-05-15T10:00:00Z");

    const period = computeMembershipPeriod({
      existingActiveEndDate: expiredEnd,
      durationDays: 30,
      now,
    });

    expect(period.startDate.toISOString()).toBe(now.toISOString());
    expect(period.endDate.toISOString()).toBe("2026-06-19T10:00:00.000Z");
  });

  it("denies membership whose endDate passed even if cron has not flipped status", () => {
    const now = new Date("2026-05-16T00:00:00Z");
    expect(
      isMembershipCurrentlyActive(
        {
          status: "ACTIVE",
          startDate: new Date("2026-04-15T00:00:00Z"),
          endDate: new Date("2026-05-15T23:59:59Z"),
        },
        now
      )
    ).toBe(false);
  });
});

describe("Dynamic 60s QR JWT & replay protection (PRD Epic 5)", () => {
  const secret = new TextEncoder().encode(
    "unit-test-secret-minimum-32-characters-long"
  );

  // Replay is blocked by the unique attendances.qr_jti column, not here.
  it("verifies a fresh QR token and rejects a forged one", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const { token } = await signAttendanceQrToken({
      userId: "11111111-1111-1111-1111-111111111111",
      secret,
      ttlSeconds: 60,
      nowSeconds: nowSec,
    });

    const fresh = await verifyAttendanceQrToken(token, {
      secret,
      now: new Date(nowSec * 1000),
    });
    expect(fresh.ok).toBe(true);

    const forged = await verifyAttendanceQrToken(token, {
      secret: new TextEncoder().encode("another-secret-minimum-32-characters-long"),
      now: new Date(nowSec * 1000),
    });
    expect(forged.ok).toBe(false);
  });

  it("rejects screenshot QR after 60 seconds", async () => {
    const nowSec = 1_780_000_000;
    const { token } = await signAttendanceQrToken({
      userId: "11111111-1111-1111-1111-111111111111",
      secret,
      ttlSeconds: 60,
      nowSeconds: nowSec,
    });

    const expired = await verifyAttendanceQrToken(token, {
      secret,
      now: new Date((nowSec + 61) * 1000),
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.reason).toBe("QR_EXPIRED");
    }
  });
});

describe("Trainer slots & Asia/Jakarta schedule rules (PRD Epic 6)", () => {
  it("computes WIB slots excluding time-offs, confirmed bookings, and active holds", () => {
    const dateStr = "2026-12-14"; // Monday (dayOfWeek = 1)
    expect(getJakartaDayOfWeek(dateStr)).toBe(1);

    const now = parseJakartaDateTime(dateStr, "07:00");
    const slots = computeAvailableTrainerSlots({
      dateStr,
      schedules: [{ dayOfWeek: 1, startTime: "08:00", endTime: "12:00" }],
      timeOffs: [
        {
          start: parseJakartaDateTime(dateStr, "11:00"),
          end: parseJakartaDateTime(dateStr, "12:00"),
        },
      ],
      bookings: [
        // Confirmed 08:00-09:00 -> blocks
        {
          start: parseJakartaDateTime(dateStr, "08:00"),
          end: parseJakartaDateTime(dateStr, "09:00"),
          status: "CONFIRMED",
          holdExpiresAt: null,
        },
        // Active pending hold 09:00-10:00 -> blocks
        {
          start: parseJakartaDateTime(dateStr, "09:00"),
          end: parseJakartaDateTime(dateStr, "10:00"),
          status: "PENDING_PAYMENT",
          holdExpiresAt: new Date(now.getTime() + 10 * 60 * 1000),
        },
        // Expired pending hold 10:00-11:00 -> does NOT block
        {
          start: parseJakartaDateTime(dateStr, "10:00"),
          end: parseJakartaDateTime(dateStr, "11:00"),
          status: "PENDING_PAYMENT",
          holdExpiresAt: new Date(now.getTime() - 60 * 1000),
        },
      ],
      now,
    });

    expect(slots).toHaveLength(1);
    expect(slots[0]?.label).toContain("10.00");
    expect(slots[0]?.label).toContain("11.00");
  });

  it("rejects bookings outside trainer hours or overlapping time-off", () => {
    const dateStr = "2026-12-14";
    const now = parseJakartaDateTime(dateStr, "06:00");

    const invalidHours = validateBookingAgainstSchedule({
      sessionStart: parseJakartaDateTime(dateStr, "18:00"),
      sessionEnd: parseJakartaDateTime(dateStr, "19:00"),
      schedules: [{ dayOfWeek: 1, startTime: "08:00", endTime: "17:00" }],
      timeOffs: [],
      now,
    });
    expect(invalidHours.ok).toBe(false);

    const valid = validateBookingAgainstSchedule({
      sessionStart: parseJakartaDateTime(dateStr, "09:00"),
      sessionEnd: parseJakartaDateTime(dateStr, "11:00"),
      schedules: [{ dayOfWeek: 1, startTime: "08:00", endTime: "17:00" }],
      timeOffs: [],
      now,
    });
    expect(valid).toEqual({ ok: true, durationHours: 2 });
  });

  const everyDay = [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: "08:00", endTime: "12:00" }));
  const book = (dateStr: string, time: string, now: Date) => {
    const sessionStart = parseJakartaDateTime(dateStr, time);
    return validateBookingAgainstSchedule({
      sessionStart,
      sessionEnd: new Date(sessionStart.getTime() + 3_600_000),
      schedules: everyDay,
      timeOffs: [],
      now,
    }).ok;
  };
  const slotCount = (dateStr: string, now: Date) =>
    computeAvailableTrainerSlots({ dateStr, schedules: everyDay, timeOffs: [], bookings: [], now }).length;

  it("needs at least 3 hours before the session", () => {
    expect(book("2026-12-14", "10:00", parseJakartaDateTime("2026-12-14", "07:00"))).toBe(true);
    expect(book("2026-12-14", "10:00", parseJakartaDateTime("2026-12-14", "07:01"))).toBe(false);
    expect(slotCount("2026-12-14", parseJakartaDateTime("2026-12-14", "07:00"))).toBe(2);
    expect(slotCount("2026-12-14", parseJakartaDateTime("2026-12-14", "07:01"))).toBe(1);
  });

  it("allows the whole 14th WIB day ahead and nothing after it", () => {
    const now = parseJakartaDateTime("2026-12-14", "00:30"); // still Dec 13 in UTC
    expect(book("2026-12-28", "11:00", now)).toBe(true);
    expect(book("2026-12-29", "08:00", now)).toBe(false);
    expect(slotCount("2026-12-28", now)).toBe(4);
    expect(slotCount("2026-12-29", now)).toBe(0);
  });

  it("refunds a member cancel up to exactly 12 hours before", () => {
    const start = parseJakartaDateTime("2026-12-14", "20:00");
    expect(isRefundableCancel(start, parseJakartaDateTime("2026-12-14", "08:00"))).toBe(true);
    expect(isRefundableCancel(start, parseJakartaDateTime("2026-12-14", "08:01"))).toBe(false);
  });

  it("rejects impossible calendar dates instead of rolling over", () => {
    expect(() => parseJakartaDateTime("2026-02-31", "12:00")).toThrow("Tanggal tidak valid");
  });
});

describe("Midtrans status mapping (PRD Epic 4)", () => {
  it("maps Midtrans statuses cleanly", () => {
    expect(mapMidtransTransactionStatus("settlement")).toBe("PAID");
    expect(mapMidtransTransactionStatus("capture", "accept")).toBe("PAID");
    expect(mapMidtransTransactionStatus("capture", "challenge")).toBe("UNPAID");
    expect(mapMidtransTransactionStatus("expire")).toBe("EXPIRED");
    expect(mapMidtransTransactionStatus("cancel")).toBe("FAILED");
  });
});
