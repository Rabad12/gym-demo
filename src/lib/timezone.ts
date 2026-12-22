import { ClientError } from "./errors";
import { GYM_TIMEZONE } from "./env";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Converts a calendar date ("YYYY-MM-DD") and wall-clock time ("HH:mm")
 * in Asia/Jakarta (UTC+07:00, no DST) into a UTC Date instance.
 */
export function parseJakartaDateTime(dateStr: string, timeStr: string): Date {
  const dateMatch = DATE_RE.exec(dateStr);
  const timeMatch = TIME_RE.exec(timeStr);
  if (!dateMatch || !timeMatch) {
    throw new Error(
      `Format tanggal/jam tidak valid (diharapkan YYYY-MM-DD dan HH:mm): ${dateStr} ${timeStr}`
    );
  }
  const iso = `${dateStr}T${timeStr}:00+07:00`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime()) || getTodayJakartaDateStr(parsed) !== dateStr) {
    throw new ClientError("Tanggal tidak valid.");
  }
  return parsed;
}

/**
 * Returns day of week (0 = Minggu .. 6 = Sabtu) for a YYYY-MM-DD date in Asia/Jakarta.
 */
export function getJakartaDayOfWeek(dateStr: string): number {
  const noonJakarta = parseJakartaDateTime(dateStr, "12:00");
  return noonJakarta.getUTCDay();
}

export function getTodayJakartaDateStr(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: GYM_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function formatJakartaDateTime(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: GYM_TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

export function formatJakartaTime(date: Date | string): string {
  const value = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: GYM_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

export function timeStringToMinutes(timeStr: string): number {
  const match = TIME_RE.exec(timeStr);
  if (!match) {
    throw new Error(`Format jam tidak valid: ${timeStr}`);
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function minutesToTimeString(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
    .toString()
    .padStart(2, "0");
  const mins = (totalMinutes % 60).toString().padStart(2, "0");
  return `${hours}:${mins}`;
}

/** 00:00 WIB of the Jakarta calendar day that contains `now`. */
export function startOfJakartaDay(now: Date = new Date()): Date {
  return parseJakartaDateTime(getTodayJakartaDateStr(now), "00:00");
}

/** Calendar cells for "YYYY-MM", Monday first: null pads, then day numbers 1..N. */
export function getMonthCells(month: string): (number | null)[] {
  const [year, mon] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const offset = (getJakartaDayOfWeek(`${month}-01`) + 6) % 7;
  return [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
}

/** "YYYY-MM" moved by `delta` months. */
export function shiftMonth(month: string, delta: number): string {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** The ?bulan param if it is a valid "YYYY-MM" within [min, max], else max. */
export function pickMonth(
  param: string | string[] | undefined,
  min: string,
  max: string
): string {
  return typeof param === "string" &&
    /^\d{4}-(0[1-9]|1[0-2])$/.test(param) &&
    param >= min &&
    param <= max
    ? param
    : max;
}
