import { z } from "zod";
import { ClientError } from "./errors";
import { fitsSchedule, type ScheduleWindow } from "./booking";
import { prisma } from "./prisma";
import { formatJakartaDateTime } from "./timezone";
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

/**
 * Refuses new weekly hours that would leave a paid or held session outside them, like time off does.
 * shortcut: checked before the save, not inside it; fine for one admin editing at a time.
 */
export async function assertBookingsFitSchedules(
  trainers: { trainerId: string; schedules: ScheduleWindow[] }[],
  now: Date
): Promise<void> {
  const hours = new Map(trainers.map((t) => [t.trainerId, t.schedules]));
  const booked = await prisma.trainerBooking.findMany({
    where: {
      trainerId: { in: [...hours.keys()] },
      sessionEnd: { gt: now },
      OR: [{ status: "CONFIRMED" }, { status: "PENDING_PAYMENT", holdExpiresAt: { gt: now } }],
    },
    select: { trainerId: true, sessionStart: true, sessionEnd: true, member: { select: { fullName: true } } },
    orderBy: { sessionStart: "asc" },
  });
  const outside = booked.filter((b) => !fitsSchedule(b.sessionStart, b.sessionEnd, hours.get(b.trainerId) ?? []));
  if (outside.length === 0) return;
  const list = outside
    .slice(0, 5)
    .map((b) => `${b.member.fullName} ${formatJakartaDateTime(b.sessionStart)}`)
    .join(", ");
  throw new ClientError(
    `Jadwal baru membuat sesi ini di luar jam kerja: ${list}${outside.length > 5 ? ", dan lainnya" : ""}. Pindahkan atau batalkan sesinya dulu.`,
    409
  );
}
