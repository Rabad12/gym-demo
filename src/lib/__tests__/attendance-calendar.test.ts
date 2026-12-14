import { describe, expect, it } from "vitest";
import { getMonthCells, pickMonth, shiftMonth, startOfJakartaDay } from "../timezone";

describe("WIB day boundary and month grid", () => {
  it("starts the day at 00:00 WIB, not UTC", () => {
    // 01:30 WIB on 15 Dec is still 14 Dec in UTC.
    const now = new Date("2026-12-14T18:30:00Z");
    expect(startOfJakartaDay(now).toISOString()).toBe("2026-12-14T17:00:00.000Z");
  });

  it("pads to Monday and lists every day of the month", () => {
    const dec = getMonthCells("2026-12"); // 1 Dec 2026 is a Tuesday
    expect(dec.slice(0, 2)).toEqual([null, 1]);
    expect(dec.at(-1)).toBe(31);
    expect(getMonthCells("2028-02").filter(Boolean)).toHaveLength(29); // leap year
    expect(getMonthCells("2026-06")[0]).toBe(1); // 1 Jun 2026 is a Monday
  });

  it("shifts months across year boundaries", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-03", -1)).toBe("2026-02");
  });

  it("falls back to the current month for bad or out-of-range ?bulan", () => {
    expect(pickMonth("2026-11", "2026-05", "2026-12")).toBe("2026-11");
    expect(pickMonth("2026-05", "2026-05", "2026-12")).toBe("2026-05");
    for (const bad of [undefined, "", "abc", "2026-13", "2026-04", "2027-01", ["2026-11", "2026-10"]]) {
      expect(pickMonth(bad, "2026-05", "2026-12")).toBe("2026-12");
    }
  });
});
