import { describe, it, expect } from "vitest";
import { normalizePhone } from "@/lib/phone";
import { hhmmToMinutes, minutesToHHMM, dayBoundsUtc, toLocalDate } from "@/lib/time";

describe("normalizePhone", () => {
  it.each([
    ["050 123 45 67", "+994501234567"],
    ["0501234567", "+994501234567"],
    ["+994 55 987 65 43", "+994559876543"],
    ["994701112233", "+994701112233"],
  ])("%s → %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it("rejects junk", () => {
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("hello")).toBeNull();
  });
});

describe("time helpers", () => {
  it("parses and formats HH:mm", () => {
    expect(hhmmToMinutes("09:30")).toBe(570);
    expect(hhmmToMinutes("24:00")).toBe(1440);
    expect(hhmmToMinutes("24:30")).toBeNull();
    expect(hhmmToMinutes("9:5")).toBeNull();
    expect(minutesToHHMM(570)).toBe("09:30");
  });

  it("computes the UTC bounds of a Baku day", () => {
    const { start, end } = dayBoundsUtc("2026-12-14", "Asia/Baku");
    expect(start.toISOString()).toBe("2026-12-13T20:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-14T20:00:00.000Z");
  });

  it("finds the local date of a late-evening UTC instant", () => {
    expect(toLocalDate(new Date("2026-12-14T21:30:00Z"), "Asia/Baku")).toBe("2026-12-15");
  });
});
