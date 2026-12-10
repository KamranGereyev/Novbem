import { DateTime } from "luxon";

/** "YYYY-MM-DD" */
export type LocalDate = string;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  return DateTime.fromISO(value).isValid;
}

/**
 * UTC instant for a wall-clock time in the salon's zone.
 * Returns null when that wall-clock time does not exist (spring-forward gap).
 */
export function wallClockToUtc(date: LocalDate, minuteOfDay: number, zone: string): Date | null {
  const [year, month, day] = date.split("-").map(Number);
  if (minuteOfDay === 1440) {
    // End of day = start of the next day.
    const next = DateTime.fromObject({ year, month, day }, { zone }).plus({ days: 1 }).startOf("day");
    return next.toJSDate();
  }
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const dt = DateTime.fromObject({ year, month, day, hour, minute }, { zone });
  if (!dt.isValid || dt.hour !== hour || dt.minute !== minute) return null;
  return dt.toJSDate();
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a local date. */
export function weekdayOf(date: LocalDate): number {
  return DateTime.fromISO(date).weekday;
}

/** UTC bounds [start, end) of a local calendar day in the zone. */
export function dayBoundsUtc(date: LocalDate, zone: string): { start: Date; end: Date } {
  const start = DateTime.fromISO(date, { zone }).startOf("day");
  return { start: start.toJSDate(), end: start.plus({ days: 1 }).toJSDate() };
}

/** Local calendar date of an instant in the zone. */
export function toLocalDate(instant: Date, zone: string): LocalDate {
  return DateTime.fromJSDate(instant, { zone }).toISODate()!;
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return DateTime.fromISO(date).plus({ days }).toISODate()!;
}

/** "HH:mm" of an instant in the zone. */
export function formatTime(instant: Date, zone: string): string {
  return DateTime.fromJSDate(instant, { zone }).toFormat("HH:mm");
}

export function minutesToHHMM(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export function hhmmToMinutes(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}
