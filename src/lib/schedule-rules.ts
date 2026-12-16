import type { ScheduleWindow } from "./booking";

// First problem with one trainer's weekly windows, or null when they are fine.
// Times are "HH:mm" text, which compares correctly as text.
export function scheduleProblem(schedules: Pick<ScheduleWindow, "dayOfWeek" | "startTime" | "endTime">[]): string | null {
  if (schedules.some((s) => s.startTime >= s.endTime)) {
    return "Jam mulai harus lebih awal dari jam selesai.";
  }
  const overlaps = schedules.some((a, i) =>
    schedules.some(
      (b, j) => i < j && a.dayOfWeek === b.dayOfWeek && a.startTime < b.endTime && b.startTime < a.endTime
    )
  );
  return overlaps ? "Ada jam kerja yang tumpang tindih di hari yang sama." : null;
}
