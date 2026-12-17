import { describe, expect, it } from "vitest";
import { applyShift, sameSchedule } from "../schedule-shift";

const senin = { dayOfWeek: 1, startTime: "08:00", endTime: "17:00" };
const selasa = { dayOfWeek: 2, startTime: "08:00", endTime: "17:00" };

describe("applyShift", () => {
  it("sets the shift on the picked days and leaves other days alone", () => {
    const rows = applyShift([senin, selasa], [1, 3], { startTime: "07:00", endTime: "13:00" });
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.dayOfWeek === 1)).toEqual([{ dayOfWeek: 1, startTime: "07:00", endTime: "13:00" }]);
    expect(rows).toContainEqual(selasa);
    expect(rows).toContainEqual({ dayOfWeek: 3, startTime: "07:00", endTime: "13:00" });
  });

  it("replaces an existing window on a picked day instead of stacking a second one", () => {
    const rows = applyShift([senin], [1], { startTime: "13:00", endTime: "20:00" });
    expect(rows).toEqual([{ dayOfWeek: 1, startTime: "13:00", endTime: "20:00" }]);
  });

  it("clears the picked days for Libur", () => {
    expect(applyShift([senin, selasa], [1], null)).toEqual([selasa]);
  });
});

describe("sameSchedule", () => {
  it("ignores the order of windows", () => {
    expect(sameSchedule([senin, selasa], [selasa, senin])).toBe(true);
  });

  it("sees a changed time as a change", () => {
    expect(sameSchedule([senin], [{ ...senin, endTime: "18:00" }])).toBe(false);
  });
});
