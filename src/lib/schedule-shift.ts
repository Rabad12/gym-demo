import type { ScheduleWindow } from "./booking";

// Shift presets for the admin schedule. Change the hours here; nothing else needs to change.
export const SHIFT_TEMPLATES: { key: string; label: string; window: { startTime: string; endTime: string } | null }[] = [
  { key: "pagi", label: "Pagi", window: { startTime: "07:00", endTime: "13:00" } },
  { key: "siang", label: "Siang", window: { startTime: "13:00", endTime: "20:00" } },
  { key: "full", label: "Full", window: { startTime: "07:00", endTime: "20:00" } },
  { key: "libur", label: "Libur", window: null },
];

// Monday first, the way the gym week reads. DAY_NAMES numbers Sunday as 0.
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

// Replaces the windows on the picked days with the shift (or clears them for "Libur").
// Other days are left as they are.
export function applyShift(
  rows: ScheduleWindow[],
  days: number[],
  window: { startTime: string; endTime: string } | null
): ScheduleWindow[] {
  const kept = rows.filter((r) => !days.includes(r.dayOfWeek));
  if (!window) return kept;
  return [...kept, ...days.map((dayOfWeek) => ({ dayOfWeek, ...window }))];
}

// Same windows regardless of order: the server sorts them, the editor may not.
export function sameSchedule(a: ScheduleWindow[], b: ScheduleWindow[]): boolean {
  const key = (rows: ScheduleWindow[]) =>
    rows.map((r) => `${r.dayOfWeek} ${r.startTime} ${r.endTime}`).sort().join("|");
  return key(a) === key(b);
}
