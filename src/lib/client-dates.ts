/** Date helpers that are safe in the browser (no luxon). Dates are "YYYY-MM-DD" strings. */

export function todayInZone(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDaysStr(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Formats a calendar date (not an instant), e.g. "15 dekabr" / "пн, 15". */
export function formatDay(date: string, locale: string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...opts, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}

export function formatClock(iso: string | Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}

export function hourInZone(iso: string, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone }).format(new Date(iso)));
}

export function formatInstantDate(iso: string | Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", weekday: "long", timeZone }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}

/** "11 dekabr" / "11 декабря": for sentences where a weekday would read badly. */
export function formatInstantDayMonth(iso: string | Date, timeZone: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone }).format(
    typeof iso === "string" ? new Date(iso) : iso,
  );
}
