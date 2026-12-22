import { describe, expect, it } from "vitest";
import { memberNotices } from "../member-notices";

const NOW = new Date("2026-12-18T03:00:00Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);

describe("memberNotices", () => {
  it("is empty when nothing happened", () => {
    expect(memberNotices({ refunds: [], gymCancels: [], memberships: [], now: NOW })).toEqual([]);
  });

  it("tells about a refund in progress and one that is done", () => {
    const notices = memberNotices({
      refunds: [
        { status: "REFUND_NEEDED", amount: 300000 },
        { status: "REFUNDED", amount: 150000 },
      ],
      gymCancels: [],
      memberships: [],
      now: NOW,
    });
    expect(notices).toHaveLength(2);
    expect(notices[0].text).toContain("sedang diproses");
    expect(notices[0].text).toContain("300.000");
    expect(notices[1].text).toContain("sudah dikembalikan");
  });

  it("tells about a session the gym called off, with its reason", () => {
    const [notice] = memberNotices({
      refunds: [],
      gymCancels: [{ trainerName: "Budi", sessionStart: at(2), cancelReason: "Sakit" }],
      memberships: [],
      now: NOW,
    });
    expect(notice.text).toContain("Budi");
    expect(notice.text).toContain("Sakit");
  });

  it("warns 7 days before the membership ends, unless a renewal follows it", () => {
    const ending = { status: "ACTIVE", endDate: at(5) };
    expect(memberNotices({ refunds: [], gymCancels: [], memberships: [ending], now: NOW })[0].text).toContain("5 hari");
    expect(
      memberNotices({ refunds: [], gymCancels: [], memberships: [ending, { status: "ACTIVE", endDate: at(35) }], now: NOW })
    ).toEqual([]);
    expect(memberNotices({ refunds: [], gymCancels: [], memberships: [{ status: "ACTIVE", endDate: at(8) }], now: NOW })).toEqual([]);
  });
});
