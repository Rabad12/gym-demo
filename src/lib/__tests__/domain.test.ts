import crypto from "crypto";
import { describe, expect, it } from "vitest";
import {
  computeAvailableTrainerSlots,
  validateBookingAgainstSchedule,
} from "../booking";
import {
  computeMembershipPeriod,
  isMembershipCurrentlyActive,
} from "../membership";
import {
  mapMidtransTransactionStatus,
  verifyMidtransSignature,
} from "../payment/midtrans";
import {
  signAttendanceQrToken,
  verifyAttendanceQrToken,
  type ReplayStore,
} from "../qr";
import { getJakartaDayOfWeek, parseJakartaDateTime } from "../timezone";

function createTestReplayStore(): ReplayStore {
  const seen = new Set<string>();
  return {
    consume(jti: string) {
      if (seen.has(jti)) return false;
      seen.add(jti);
      return true;
    },
  };
}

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

  it("verifies fresh QR token once and rejects immediate replay", async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const replayStore = createTestReplayStore();
    const { token } = await signAttendanceQrToken({
      userId: "11111111-1111-1111-1111-111111111111",
      secret,
      ttlSeconds: 60,
      nowSeconds: nowSec,
    });

    const first = await verifyAttendanceQrToken(token, {
      secret,
      replayStore,
      now: new Date(nowSec * 1000),
    });
    expect(first.ok).toBe(true);

    const second = await verifyAttendanceQrToken(token, {
      secret,
      replayStore,
      now: new Date((nowSec + 5) * 1000),
    });
    expect(second.ok).toBe(false);
    if (!second.ok) {
      expect(second.reason).toBe("QR_REPLAYED");
    }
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
      replayStore: createTestReplayStore(),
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

    const now = parseJakartaDateTime(dateStr, "07:30");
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
    const now = parseJakartaDateTime(dateStr, "07:00");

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
});

describe("Midtrans signature & status mapping (PRD Epic 4)", () => {
  it("verifies authentic SHA-512 Midtrans webhook signature", () => {
    const serverKey = "SB-Mid-server-TESTKEY";
    const orderId = "ORD-12345";
    const statusCode = "200";
    const grossAmount = "350000.00";
    const signatureKey = crypto
      .createHash("sha512")
      .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
      .digest("hex");

    expect(
      verifyMidtransSignature({
        orderId,
        statusCode,
        grossAmount,
        signatureKey,
        serverKey,
      })
    ).toBe(true);

    expect(
      verifyMidtransSignature({
        orderId,
        statusCode,
        grossAmount,
        signatureKey: signatureKey.replace(/^./, signatureKey[0] === "a" ? "b" : "a"),
        serverKey,
      })
    ).toBe(false);
  });

  it("maps Midtrans statuses cleanly", () => {
    expect(mapMidtransTransactionStatus("settlement")).toBe("PAID");
    expect(mapMidtransTransactionStatus("capture", "accept")).toBe("PAID");
    expect(mapMidtransTransactionStatus("capture", "challenge")).toBe("UNPAID");
    expect(mapMidtransTransactionStatus("expire")).toBe("EXPIRED");
    expect(mapMidtransTransactionStatus("cancel")).toBe("FAILED");
  });
});
