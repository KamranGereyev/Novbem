/**
 * Free-time calculation. Pure: no database, no clock. Everything it needs is passed in,
 * so the edge cases are covered by unit tests (tests/unit/slots.test.ts).
 *
 * Rules:
 * - Candidate start times sit on a grid of `stepMinutes` from local midnight (15 min by default).
 * - The whole service [start, start + duration) must fit inside one working interval of the master.
 * - It must not overlap a busy interval (existing booking or time off). Touching is fine:
 *   a booking ending at 11:00 leaves 11:00 free.
 * - It must start at least `minNoticeMinutes` after `now`.
 * - Times are wall-clock in the salon zone; the returned instants are UTC.
 */
import { type LocalDate, wallClockToUtc, weekdayOf } from "./time";

export type Interval = { start: Date; end: Date };

export type WeeklyHours = { weekday: number; startMinute: number; endMinute: number };

export type MasterAvailabilityInput = {
  id: string;
  workingHours: WeeklyHours[];
  /** Existing bookings and time off that overlap the day. */
  busy: Interval[];
};

export type SlotInput = {
  date: LocalDate;
  timezone: string;
  durationMinutes: number;
  stepMinutes: number;
  now: Date;
  minNoticeMinutes: number;
  masters: MasterAvailabilityInput[];
};

export type Slot = {
  start: Date;
  end: Date;
  /** Masters who can take this slot, in the order they were given. */
  masterIds: string[];
};

const MINUTE = 60_000;

function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

function within(inner: Interval, outer: Interval): boolean {
  return inner.start >= outer.start && inner.end <= outer.end;
}

/** Working intervals of a master on a date, as UTC instants. */
export function workingIntervals(hours: WeeklyHours[], date: LocalDate, timezone: string): Interval[] {
  const weekday = weekdayOf(date);
  const out: Interval[] = [];
  for (const h of hours) {
    if (h.weekday !== weekday) continue;
    const start = wallClockToUtc(date, h.startMinute, timezone);
    const end = wallClockToUtc(date, h.endMinute, timezone);
    if (start && end && end > start) out.push({ start, end });
  }
  return out;
}

export function computeSlots(input: SlotInput): Slot[] {
  const { date, timezone, durationMinutes, stepMinutes, now, minNoticeMinutes, masters } = input;
  if (durationMinutes <= 0 || stepMinutes <= 0) return [];
  const earliest = new Date(now.getTime() + minNoticeMinutes * MINUTE);

  const perMaster = masters.map((m) => ({
    id: m.id,
    working: workingIntervals(m.workingHours, date, timezone),
    busy: m.busy,
  }));

  const slots: Slot[] = [];
  for (let minute = 0; minute < 1440; minute += stepMinutes) {
    const start = wallClockToUtc(date, minute, timezone);
    if (!start) continue; // wall-clock time skipped by a DST change
    if (start < earliest) continue;
    const candidate: Interval = { start, end: new Date(start.getTime() + durationMinutes * MINUTE) };

    const free = perMaster
      .filter((m) => m.working.some((w) => within(candidate, w)) && !m.busy.some((b) => overlaps(candidate, b)))
      .map((m) => m.id);

    if (free.length > 0) slots.push({ start: candidate.start, end: candidate.end, masterIds: free });
  }
  return slots;
}

/** True when the master is free for the whole interval (used to validate a chosen slot). */
export function isMasterFree(
  candidate: Interval,
  master: MasterAvailabilityInput,
  date: LocalDate,
  timezone: string,
): boolean {
  const working = workingIntervals(master.workingHours, date, timezone);
  return working.some((w) => within(candidate, w)) && !master.busy.some((b) => overlaps(candidate, b));
}
