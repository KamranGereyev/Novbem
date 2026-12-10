import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { closeDb } from "@/db";
import { bookings, clients, notifications, timeOff } from "@/db/schema";
import {
  BookingError,
  cancelBooking,
  createBooking,
  getSlots,
  rescheduleBooking,
  setBookingStatus,
} from "@/lib/booking";
import { processDueNotifications } from "@/lib/notifications/outbox";
import { LogChannel } from "@/lib/notifications/channels/log";
import { formatTime } from "@/lib/time";
import { MONDAY, TZ, at, createFixture, resetDb } from "./helpers";

const NOW = at(MONDAY, "08:00");

beforeEach(async () => {
  await resetDb();
});
afterAll(async () => {
  await closeDb();
});

const base = (f: Awaited<ReturnType<typeof createFixture>>, over: Partial<Parameters<typeof createBooking>[1]> = {}) => ({
  salon: f.salon,
  serviceId: f.haircut.id,
  masterId: f.a.id as string | null,
  startsAt: at(MONDAY, "12:00"),
  clientName: "Elvin",
  clientPhone: "050 123 45 67",
  locale: "az" as const,
  source: "online" as const,
  now: NOW,
  ...over,
});

describe("database guard against double booking", () => {
  it("rejects an overlapping booking for the same master at the database level", async () => {
    const f = await createFixture();
    await createBooking(f.db, base(f));
    const [client] = await f.db.select().from(clients);
    await expect(
      f.db.insert(bookings).values({
        salonId: f.salon.id,
        masterId: f.a.id,
        serviceId: f.haircut.id,
        clientId: client.id,
        startsAt: at(MONDAY, "12:30"),
        endsAt: at(MONDAY, "13:30"),
        source: "manual",
        manageToken: "raw-insert",
      }),
    ).rejects.toMatchObject({ cause: { code: "23P01" } });
  });

  it("lets exactly one of many simultaneous requests win the same slot", async () => {
    const f = await createFixture();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, i) => createBooking(f.db, base(f, { clientPhone: `050 000 00 0${i}` }))),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(failed.every((r) => r.reason instanceof BookingError && r.reason.code === "SLOT_TAKEN")).toBe(true);
    expect(await f.db.select().from(bookings)).toHaveLength(1);
  });

  it("'any master' fills both masters, then reports the slot as taken", async () => {
    const f = await createFixture();
    const results = await Promise.allSettled(
      Array.from({ length: 3 }, (_, i) =>
        createBooking(f.db, base(f, { masterId: null, clientPhone: `055 000 00 1${i}` })),
      ),
    );
    const ok = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<{ masterId: string }>[];
    expect(ok).toHaveLength(2);
    expect(new Set(ok.map((r) => r.value.masterId))).toEqual(new Set([f.a.id, f.b.id]));
  });

  it("a cancelled booking frees the time", async () => {
    const f = await createFixture();
    const b = await createBooking(f.db, base(f));
    await cancelBooking(f.db, { bookingId: b.id, salonId: f.salon.id, by: "client", now: NOW });
    await expect(createBooking(f.db, base(f, { clientPhone: "070 111 22 33" }))).resolves.toBeTruthy();
  });
});

describe("availability", () => {
  it("hides booked time and time off, and respects the notice period", async () => {
    const f = await createFixture();
    await createBooking(f.db, base(f, { startsAt: at(MONDAY, "13:00") })); // A 13:00–14:00
    await f.db.insert(timeOff).values({ masterId: f.a.id, startsAt: at(MONDAY, "16:00"), endsAt: at(MONDAY, "19:00") });

    const slots = await getSlots(f.db, { salon: f.salon, serviceId: f.haircut.id, date: MONDAY, masterId: f.a.id, now: at(MONDAY, "10:20") });
    const t = slots.map((s) => formatTime(s.start, TZ));
    expect(t[0]).toBe("11:30"); // 10:20 + 60 min notice → 11:20 → next grid time
    expect(t).toContain("12:00"); // ends exactly when the booking starts
    expect(t).not.toContain("12:15"); // would overlap the 13:00 booking
    expect(t).not.toContain("13:30");
    expect(t).toContain("14:00");
    expect(t.at(-1)).toBe("15:00"); // 16:00 onwards is time off
  });

  it("offers nothing beyond the booking horizon or in the past", async () => {
    const f = await createFixture();
    expect(await getSlots(f.db, { salon: f.salon, serviceId: f.haircut.id, date: "2027-03-01", now: NOW })).toEqual([]);
    expect(await getSlots(f.db, { salon: f.salon, serviceId: f.haircut.id, date: "2026-12-12", now: NOW })).toEqual([]);
  });

  it("rejects an online booking outside working hours but lets the salon add one manually", async () => {
    const f = await createFixture();
    await expect(createBooking(f.db, base(f, { startsAt: at(MONDAY, "20:00") }))).rejects.toMatchObject({
      code: "SLOT_TAKEN",
    });
    await expect(
      createBooking(f.db, base(f, { startsAt: at(MONDAY, "20:00"), source: "manual" })),
    ).resolves.toMatchObject({ source: "manual" });
  });

  it("rejects an invalid phone number", async () => {
    const f = await createFixture();
    await expect(createBooking(f.db, base(f, { clientPhone: "12" }))).rejects.toMatchObject({ code: "INVALID_PHONE" });
  });
});

describe("move, cancel and visit status", () => {
  it("a client can move to a free slot but not onto another booking", async () => {
    const f = await createFixture();
    const mine = await createBooking(f.db, base(f));
    await createBooking(f.db, base(f, { startsAt: at(MONDAY, "15:00"), clientPhone: "077 222 33 44" }));

    await expect(
      rescheduleBooking(f.db, { bookingId: mine.id, salon: f.salon, startsAt: at(MONDAY, "15:30"), by: "client", now: NOW }),
    ).rejects.toMatchObject({ code: "SLOT_TAKEN" });

    const moved = await rescheduleBooking(f.db, {
      bookingId: mine.id,
      salon: f.salon,
      startsAt: at(MONDAY, "12:30"), // overlaps its own old time, which is fine
      by: "client",
      now: NOW,
    });
    expect(moved.startsAt.toISOString()).toBe(at(MONDAY, "12:30").toISOString());
  });

  it("the salon can move a booking to another master", async () => {
    const f = await createFixture();
    const b = await createBooking(f.db, base(f));
    const moved = await rescheduleBooking(f.db, {
      bookingId: b.id,
      salon: f.salon,
      startsAt: at(MONDAY, "12:00"),
      masterId: f.b.id,
      by: "salon",
      now: NOW,
    });
    expect(moved.masterId).toBe(f.b.id);
  });

  it("a client cannot cancel after the visit started; the salon can mark a no-show", async () => {
    const f = await createFixture();
    const b = await createBooking(f.db, base(f));
    await expect(
      cancelBooking(f.db, { bookingId: b.id, salonId: f.salon.id, by: "client", now: at(MONDAY, "12:10") }),
    ).rejects.toMatchObject({ code: "TOO_LATE" });
    const marked = await setBookingStatus(f.db, { bookingId: b.id, salonId: f.salon.id, status: "no_show" });
    expect(marked.status).toBe("no_show");
  });

  it("another salon cannot touch the booking", async () => {
    const f = await createFixture();
    const other = await createFixture("other-salon");
    const b = await createBooking(f.db, base(f));
    await expect(
      cancelBooking(f.db, { bookingId: b.id, salonId: other.salon.id, by: "salon", now: NOW }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("notifications outbox", () => {
  it("sends the confirmation now and each reminder at its time, in the client's language", async () => {
    const f = await createFixture();
    const startsAt = at("2026-12-16", "12:00"); // Wednesday
    const b = await createBooking(f.db, base(f, { startsAt, locale: "ru" }));

    const channel = new LogChannel();
    const first = await processDueNotifications(f.db, { now: NOW, channel });
    expect(first).toEqual({ sent: 2, skipped: 0, failed: 0 }); // client confirmation + master A
    expect(channel.sent[0].text).toContain("Вы записаны");
    expect(channel.sent[0].text).toContain(`/ru/b/${b.manageToken}`);

    const day = await processDueNotifications(f.db, { now: at("2026-12-15", "12:00"), channel });
    expect(day.sent).toBe(1);
    expect(channel.sent.at(-1)!.text).toContain("Напоминаем");

    const twoHours = await processDueNotifications(f.db, { now: at("2026-12-16", "10:00"), channel });
    expect(twoHours.sent).toBe(1);
    expect(await processDueNotifications(f.db, { now: at("2026-12-16", "11:00"), channel })).toEqual({
      sent: 0,
      skipped: 0,
      failed: 0,
    });
  });

  it("drops reminders after a cancel and tells the master", async () => {
    const f = await createFixture();
    const b = await createBooking(f.db, base(f, { startsAt: at("2026-12-16", "12:00") }));
    await cancelBooking(f.db, { bookingId: b.id, salonId: f.salon.id, by: "client", now: NOW });
    const channel = new LogChannel();
    await processDueNotifications(f.db, { now: at("2026-12-17", "00:00"), channel });
    expect(channel.sent.map((m) => m.text.split(":")[0])).toEqual(["Yeni yazılış", "Yazılış ləğv edildi"]);
    const pending = await f.db
      .select()
      .from(notifications)
      .where(and(eq(notifications.bookingId, b.id), eq(notifications.status, "pending")));
    expect(pending).toHaveLength(0);
  });

  it("skips master messages when the master has no phone", async () => {
    const f = await createFixture();
    await createBooking(f.db, base(f, { masterId: f.b.id }));
    const r = await processDueNotifications(f.db, { now: NOW, channel: new LogChannel() });
    expect(r).toEqual({ sent: 1, skipped: 1, failed: 0 });
  });
});
