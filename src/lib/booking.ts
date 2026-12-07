import {
  formatJakartaTime,
  getJakartaDayOfWeek,
  minutesToTimeString,
  parseJakartaDateTime,
  timeStringToMinutes,
} from "./timezone";

export interface ScheduleWindow {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface TimeInterval {
  start: Date;
  end: Date;
}

export interface BookingConflictInterval extends TimeInterval {
  status: "PENDING_PAYMENT" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  holdExpiresAt: Date | null;
}

export interface AvailableSlot {
  startIso: string;
  endIso: string;
  label: string;
}

export function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.start.getTime() < b.end.getTime() && a.end.getTime() > b.start.getTime();
}

export function isBlockingBooking(
  booking: BookingConflictInterval,
  now: Date
): boolean {
  if (booking.status === "CONFIRMED") return true;
  if (booking.status === "PENDING_PAYMENT") {
    return !booking.holdExpiresAt || booking.holdExpiresAt.getTime() > now.getTime();
  }
  return false;
}

/**
 * Computes available 60-minute booking slots for a given Jakarta calendar date ("YYYY-MM-DD").
 */
export function computeAvailableTrainerSlots(options: {
  dateStr: string;
  schedules: ScheduleWindow[];
  timeOffs: TimeInterval[];
  bookings: BookingConflictInterval[];
  slotMinutes?: number;
  now?: Date;
}): AvailableSlot[] {
  const slotMinutes = options.slotMinutes ?? 60;
  const now = options.now ?? new Date();
  const dayOfWeek = getJakartaDayOfWeek(options.dateStr);

  const daySchedules = options.schedules.filter(
    (s) => s.dayOfWeek === dayOfWeek
  );
  if (daySchedules.length === 0) return [];

  const blockingBookings = options.bookings.filter((b) =>
    isBlockingBooking(b, now)
  );
  const blockers: TimeInterval[] = [...options.timeOffs, ...blockingBookings];

  const slots: AvailableSlot[] = [];

  for (const sched of daySchedules) {
    const startMin = timeStringToMinutes(sched.startTime);
    const endMin = timeStringToMinutes(sched.endTime);

    for (let cursor = startMin; cursor + slotMinutes <= endMin; cursor += slotMinutes) {
      const slotStart = parseJakartaDateTime(
        options.dateStr,
        minutesToTimeString(cursor)
      );
      const slotEnd = parseJakartaDateTime(
        options.dateStr,
        minutesToTimeString(cursor + slotMinutes)
      );

      if (slotStart.getTime() <= now.getTime()) {
        continue;
      }

      const candidate: TimeInterval = { start: slotStart, end: slotEnd };
      const hasConflict = blockers.some((b) => intervalsOverlap(candidate, b));
      if (!hasConflict) {
        slots.push({
          startIso: slotStart.toISOString(),
          endIso: slotEnd.toISOString(),
          label: `${formatJakartaTime(slotStart)} - ${formatJakartaTime(slotEnd)} WIB`,
        });
      }
    }
  }

  return slots;
}

/**
 * Validates that a requested booking window falls within trainer working hours
 * in Asia/Jakarta and does not conflict with time-offs.
 */
export function validateBookingAgainstSchedule(options: {
  sessionStart: Date;
  sessionEnd: Date;
  schedules: ScheduleWindow[];
  timeOffs: TimeInterval[];
  now?: Date;
}): { ok: true; durationHours: number } | { ok: false; message: string } {
  const now = options.now ?? new Date();
  const diffMs = options.sessionEnd.getTime() - options.sessionStart.getTime();

  if (diffMs <= 0) {
    return { ok: false, message: "Waktu selesai harus setelah waktu mulai." };
  }
  if (options.sessionStart.getTime() <= now.getTime()) {
    return { ok: false, message: "Waktu booking harus di masa mendatang." };
  }

  const diffMinutes = Math.round(diffMs / 60000);
  if (diffMinutes < 60 || diffMinutes % 60 !== 0) {
    return {
      ok: false,
      message: "Durasi sesi harus kelipatan 60 menit (minimal 1 jam).",
    };
  }

  // Convert UTC timestamps to Jakarta wall-clock date/minutes (UTC+7 fixed).
  const jakartaStart = new Date(options.sessionStart.getTime() + 7 * 3600 * 1000);
  const jakartaEnd = new Date(options.sessionEnd.getTime() + 7 * 3600 * 1000);

  const sameJakartaDate =
    jakartaStart.getUTCFullYear() === jakartaEnd.getUTCFullYear() &&
    jakartaStart.getUTCMonth() === jakartaEnd.getUTCMonth() &&
    jakartaStart.getUTCDate() === jakartaEnd.getUTCDate();

  if (!sameJakartaDate) {
    return {
      ok: false,
      message: "Sesi trainer harus berlangsung pada tanggal WIB yang sama.",
    };
  }

  const dayOfWeek = jakartaStart.getUTCDay();
  const reqStartMin =
    jakartaStart.getUTCHours() * 60 + jakartaStart.getUTCMinutes();
  const reqEndMin = jakartaEnd.getUTCHours() * 60 + jakartaEnd.getUTCMinutes();

  const fitsSchedule = options.schedules.some((s) => {
    if (s.dayOfWeek !== dayOfWeek) return false;
    return (
      reqStartMin >= timeStringToMinutes(s.startTime) &&
      reqEndMin <= timeStringToMinutes(s.endTime)
    );
  });

  if (!fitsSchedule) {
    return {
      ok: false,
      message: "Jam yang dipilih di luar jadwal operasional trainer.",
    };
  }

  const overlapsTimeOff = options.timeOffs.some((off) =>
    intervalsOverlap(
      { start: options.sessionStart, end: options.sessionEnd },
      off
    )
  );

  if (overlapsTimeOff) {
    return {
      ok: false,
      message: "Trainer sedang cuti atau tidak tersedia pada jam tersebut.",
    };
  }

  return { ok: true, durationHours: diffMinutes / 60 };
}
