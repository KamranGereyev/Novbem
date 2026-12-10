import { describe, it, expect } from "vitest";
import { computeSlots, type SlotInput, type MasterAvailabilityInput } from "@/lib/slots";
import { formatTime, wallClockToUtc } from "@/lib/time";

const TZ = "Asia/Baku"; // UTC+4, no DST
const MONDAY = "2026-12-14";
const SUNDAY = "2026-12-13";
// "now" far in the past so the notice rule does not interfere unless a test sets it.
const LONG_AGO = new Date("2026-01-01T00:00:00Z");

const at = (date: string, hhmm: string, tz = TZ) => {
  const [h, m] = hhmm.split(":").map(Number);
  return wallClockToUtc(date, h * 60 + m, tz)!;
};

function master(id: string, overrides: Partial<MasterAvailabilityInput> = {}): MasterAvailabilityInput {
  return {
    id,
    // Mon–Sat 10:00–19:00, Sunday off.
    workingHours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute: 600, endMinute: 1140 })),
    busy: [],
    ...overrides,
  };
}

function run(partial: Partial<SlotInput>) {
  const input: SlotInput = {
    date: MONDAY,
    timezone: TZ,
    durationMinutes: 60,
    stepMinutes: 15,
    now: LONG_AGO,
    minNoticeMinutes: 0,
    masters: [master("a")],
    ...partial,
  };
  return computeSlots(input);
}

const times = (slots: ReturnType<typeof run>, tz = TZ) => slots.map((s) => formatTime(s.start, tz));

describe("computeSlots", () => {
  it("offers 15-minute steps inside the working day", () => {
    const t = times(run({}));
    expect(t[0]).toBe("10:00");
    expect(t[1]).toBe("10:15");
    expect(t).toContain("12:45");
  });

  it("allows a service that ends exactly at closing time, not one that runs past it", () => {
    const t = times(run({ durationMinutes: 60 }));
    expect(t.at(-1)).toBe("18:00"); // 18:00–19:00 fits
    expect(t).not.toContain("18:15"); // would end 19:15
  });

  it("returns nothing on a day off", () => {
    expect(run({ date: SUNDAY })).toEqual([]);
  });

  it("returns nothing when the service is longer than the working day", () => {
    const short = master("a", { workingHours: [{ weekday: 1, startMinute: 600, endMinute: 660 }] });
    expect(run({ masters: [short], durationMinutes: 90 })).toEqual([]);
  });

  it("a long service needs one uninterrupted interval", () => {
    // 90-minute haircut + beard; booking 13:00–14:00 splits the day.
    const m = master("a", { busy: [{ start: at(MONDAY, "13:00"), end: at(MONDAY, "14:00") }] });
    const t = times(run({ masters: [m], durationMinutes: 90 }));
    expect(t).toContain("11:30"); // 11:30–13:00 fits right before the booking
    expect(t).not.toContain("11:45"); // would run into 13:00
    expect(t).not.toContain("12:30");
    expect(t).toContain("14:00"); // free right after the booking ends
  });

  it("treats touching bookings as free, overlapping ones as busy", () => {
    const m = master("a", { busy: [{ start: at(MONDAY, "11:00"), end: at(MONDAY, "12:00") }] });
    const t = times(run({ masters: [m], durationMinutes: 30 }));
    expect(t).toContain("10:30"); // ends 11:00
    expect(t).not.toContain("10:45"); // overlaps 11:00–11:15
    expect(t).not.toContain("11:30");
    expect(t).toContain("12:00");
  });

  it("keeps the 15-minute grid after a booking that ends off-grid", () => {
    const m = master("a", { busy: [{ start: at(MONDAY, "10:00"), end: at(MONDAY, "10:40") }] });
    const t = times(run({ masters: [m], durationMinutes: 30 }));
    expect(t[0]).toBe("10:45");
  });

  it("respects a break between two working intervals", () => {
    const m = master("a", {
      workingHours: [
        { weekday: 1, startMinute: 600, endMinute: 780 }, // 10:00–13:00
        { weekday: 1, startMinute: 840, endMinute: 1140 }, // 14:00–19:00
      ],
    });
    const t = times(run({ masters: [m], durationMinutes: 60 }));
    expect(t).toContain("12:00");
    expect(t).not.toContain("12:15"); // would run into the break
    expect(t).not.toContain("13:30");
    expect(t).toContain("14:00");
  });

  it("blocks time off (partial day)", () => {
    const m = master("a", { busy: [{ start: at(MONDAY, "15:00"), end: at(MONDAY, "19:00") }] });
    const t = times(run({ masters: [m], durationMinutes: 60 }));
    expect(t.at(-1)).toBe("14:00");
  });

  it("hides past times and the minimum notice on the current day", () => {
    const now = at(MONDAY, "12:05");
    const t = times(run({ now, minNoticeMinutes: 60, durationMinutes: 30 }));
    expect(t[0]).toBe("13:15"); // first grid time at or after 13:05
  });

  it("returns nothing for a date in the past", () => {
    expect(run({ now: at("2026-12-15", "09:00") })).toEqual([]);
  });

  it("'any master' merges masters and lists who is free", () => {
    const a = master("a", { busy: [{ start: at(MONDAY, "10:00"), end: at(MONDAY, "12:00") }] });
    const b = master("b");
    const slots = run({ masters: [a, b], durationMinutes: 60 });
    const ten = slots.find((s) => formatTime(s.start, TZ) === "10:00")!;
    const noon = slots.find((s) => formatTime(s.start, TZ) === "12:00")!;
    expect(ten.masterIds).toEqual(["b"]);
    expect(noon.masterIds).toEqual(["a", "b"]);
  });

  it("returns instants in UTC (Baku is UTC+4)", () => {
    const [first] = run({});
    expect(first.start.toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(first.end.toISOString()).toBe("2026-12-14T07:00:00.000Z");
  });

  it("works across a daylight-saving change in zones that have one", () => {
    // Europe/Berlin springs forward on 2026-03-29 at 02:00 → 03:00.
    const date = "2026-03-29"; // Sunday
    const m = master("a", { workingHours: [{ weekday: 7, startMinute: 60, endMinute: 300 }] }); // 01:00–05:00
    const slots = computeSlots({
      date,
      timezone: "Europe/Berlin",
      durationMinutes: 60,
      stepMinutes: 30,
      now: LONG_AGO,
      minNoticeMinutes: 0,
      masters: [m],
    });
    const t = times(slots, "Europe/Berlin");
    expect(t).not.toContain("02:00"); // that wall-clock time does not exist
    expect(t).not.toContain("02:30");
    // 01:00–05:00 local is only 3 real hours that day; every slot still fits in it.
    for (const s of slots) expect(s.end.getTime() - s.start.getTime()).toBe(3_600_000);
    expect(t.at(-1)).toBe("04:00");
  });
});
