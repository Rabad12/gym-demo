import { z } from "zod";
import { ClientError } from "./errors";
import type { ScheduleWindow } from "./booking";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const schedulesSchema = z.array(
  z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: timeSchema,
    endTime: timeSchema,
  })
);

/** Throws a user-facing error for backwards or overlapping shifts. "HH:mm" strings compare correctly as text. */
export function assertValidSchedules(schedules: ScheduleWindow[]): void {
  if (schedules.some((s) => s.startTime >= s.endTime)) {
    throw new ClientError("Jam mulai harus lebih awal dari jam selesai.");
  }
  const overlaps = schedules.some((a, i) =>
    schedules.some(
      (b, j) =>
        i < j &&
        a.dayOfWeek === b.dayOfWeek &&
        a.startTime < b.endTime &&
        b.startTime < a.endTime
    )
  );
  if (overlaps) {
    throw new ClientError("Ada jam kerja yang tumpang tindih di hari yang sama.");
  }
}

/** Shifts sent as a JSON string inside a multipart form. At least one is required. */
export function parseSchedulesField(value: FormDataEntryValue | null): ScheduleWindow[] {
  let raw: unknown;
  try {
    raw = JSON.parse(String(value));
  } catch {
    raw = null;
  }
  const parsed = schedulesSchema.min(1).safeParse(raw);
  if (!parsed.success) throw new ClientError("Isi minimal satu shift dengan hari dan jam yang lengkap.");
  assertValidSchedules(parsed.data);
  return parsed.data;
}
