import { z } from "zod";
import { ClientError } from "./errors";
import type { ScheduleWindow } from "./booking";
import { scheduleProblem } from "./schedule-rules";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const schedulesSchema = z.array(
  z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    startTime: timeSchema,
    endTime: timeSchema,
  })
);

/** Throws a user-facing error for backwards or overlapping shifts. */
export function assertValidSchedules(schedules: ScheduleWindow[]): void {
  const problem = scheduleProblem(schedules);
  if (problem) throw new ClientError(problem);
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
