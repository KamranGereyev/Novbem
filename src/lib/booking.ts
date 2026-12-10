/**
 * Booking service: availability, create, move, cancel, mark arrived / no-show.
 * Overlaps are finally prevented by the database (exclusion constraint), so even two
 * requests for the same slot at the same moment cannot both succeed.
 */
import { and, asc, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  bookings,
  clients,
  masterServices,
  masters,
  salons,
  services,
  timeOff,
  workingHours,
  type Salon,
} from "@/db/schema";
import { computeSlots, isMasterFree, type Interval, type MasterAvailabilityInput, type Slot } from "./slots";
import { addDays, dayBoundsUtc, toLocalDate, type LocalDate } from "./time";
import { normalizePhone } from "./phone";
import { randomToken } from "./tokens";
import { enqueueCancellation, enqueueForNewBooking, enqueueReschedule } from "./notifications/outbox";

export type BookingErrorCode =
  | "SLOT_TAKEN"
  | "OUTSIDE_HOURS"
  | "INVALID_PHONE"
  | "INVALID_INPUT"
  | "NOT_FOUND"
  | "TOO_LATE";

export class BookingError extends Error {
  constructor(public code: BookingErrorCode) {
    super(code);
  }
}

const EXCLUSION_VIOLATION = "23P01";

function pgCode(e: unknown): string | undefined {
  let cur: unknown = e;
  for (let i = 0; i < 4 && cur; i++) {
    const code = (cur as { code?: string }).code;
    if (typeof code === "string") return code;
    cur = (cur as { cause?: unknown }).cause;
  }
  return undefined;
}

type Exec = DB | Parameters<Parameters<DB["transaction"]>[0]>[0];

/** Masters (active, doing this service) with their hours and busy intervals for a day. */
export async function loadMastersForDay(
  db: Exec,
  args: { salon: Salon; serviceId: string; date: LocalDate; masterId?: string | null; ignoreBookingId?: string },
): Promise<MasterAvailabilityInput[]> {
  const { salon, serviceId, date, masterId } = args;
  const eligible = await db
    .select({ id: masters.id })
    .from(masters)
    .innerJoin(masterServices, eq(masterServices.masterId, masters.id))
    .where(
      and(
        eq(masters.salonId, salon.id),
        eq(masters.active, true),
        eq(masterServices.serviceId, serviceId),
        masterId ? eq(masters.id, masterId) : undefined,
      ),
    )
    .orderBy(asc(masters.sortOrder), asc(masters.name));
  if (eligible.length === 0) return [];
  const ids = eligible.map((m) => m.id);

  // Look a day either side so long bookings across midnight are still seen.
  const { start, end } = dayBoundsUtc(date, salon.timezone);
  const from = new Date(start.getTime() - 86_400_000);
  const to = new Date(end.getTime() + 86_400_000);

  // Sequential on purpose: inside a transaction all queries share one connection.
  const hours = await db.select().from(workingHours).where(inArray(workingHours.masterId, ids));
  const offs = await db
    .select()
    .from(timeOff)
    .where(and(inArray(timeOff.masterId, ids), lt(timeOff.startsAt, to), gt(timeOff.endsAt, from)));
  const booked = await db
      .select({ masterId: bookings.masterId, startsAt: bookings.startsAt, endsAt: bookings.endsAt })
      .from(bookings)
      .where(
        and(
          inArray(bookings.masterId, ids),
          ne(bookings.status, "cancelled"),
          lt(bookings.startsAt, to),
          gt(bookings.endsAt, from),
          args.ignoreBookingId ? ne(bookings.id, args.ignoreBookingId) : undefined,
        ),
      );

  return ids.map((id) => {
    const busy: Interval[] = [
      ...offs.filter((o) => o.masterId === id).map((o) => ({ start: o.startsAt, end: o.endsAt })),
      ...booked.filter((b) => b.masterId === id).map((b) => ({ start: b.startsAt, end: b.endsAt })),
    ];
    return {
      id,
      workingHours: hours
        .filter((h) => h.masterId === id)
        .map((h) => ({ weekday: h.weekday, startMinute: h.startMinute, endMinute: h.endMinute })),
      busy,
    };
  });
}

/** Is the date inside the window clients may book (today … today + horizon)? */
export function isBookableDate(salon: Salon, date: LocalDate, now = new Date()): boolean {
  const today = toLocalDate(now, salon.timezone);
  return date >= today && date <= addDays(today, salon.bookingHorizonDays);
}

export async function getSlots(
  db: DB,
  args: { salon: Salon; serviceId: string; date: LocalDate; masterId?: string | null; now?: Date; ignoreBookingId?: string },
): Promise<Slot[]> {
  const now = args.now ?? new Date();
  if (!isBookableDate(args.salon, args.date, now)) return [];
  const service = await getService(db, args.salon.id, args.serviceId);
  if (!service) return [];
  const mastersForDay = await loadMastersForDay(db, args);
  return computeSlots({
    date: args.date,
    timezone: args.salon.timezone,
    durationMinutes: service.durationMinutes,
    stepMinutes: args.salon.slotStepMinutes,
    now,
    minNoticeMinutes: args.salon.minNoticeMinutes,
    masters: mastersForDay,
  });
}

async function getService(db: Exec, salonId: string, serviceId: string) {
  const [s] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.salonId, salonId), eq(services.active, true)));
  return s ?? null;
}

async function upsertClient(db: Exec, salonId: string, name: string, phone: string) {
  const [c] = await db
    .insert(clients)
    .values({ salonId, name, phone })
    .onConflictDoUpdate({ target: [clients.salonId, clients.phone], set: { name } })
    .returning();
  return c;
}

export type CreateBookingInput = {
  salon: Salon;
  serviceId: string;
  /** null = any free master */
  masterId: string | null;
  startsAt: Date;
  clientName: string;
  clientPhone: string;
  locale: "az" | "ru";
  source: "online" | "manual";
  note?: string | null;
  now?: Date;
};

/**
 * Online bookings must fit the schedule (working hours, time off, notice, horizon).
 * Manual bookings by the salon may be placed outside hours, but never on top of another booking.
 */
export async function createBooking(db: DB, input: CreateBookingInput) {
  const now = input.now ?? new Date();
  const name = input.clientName.trim().slice(0, 80);
  if (!name) throw new BookingError("INVALID_INPUT");
  const phone = normalizePhone(input.clientPhone);
  if (!phone) throw new BookingError("INVALID_PHONE");

  return db.transaction(async (tx) => {
    const service = await getService(tx, input.salon.id, input.serviceId);
    if (!service) throw new BookingError("NOT_FOUND");
    const endsAt = new Date(input.startsAt.getTime() + service.durationMinutes * 60_000);
    const date = toLocalDate(input.startsAt, input.salon.timezone);

    let candidates: string[];
    if (input.source === "online") {
      if (!isBookableDate(input.salon, date, now)) throw new BookingError("OUTSIDE_HOURS");
      const slots = computeSlots({
        date,
        timezone: input.salon.timezone,
        durationMinutes: service.durationMinutes,
        stepMinutes: input.salon.slotStepMinutes,
        now,
        minNoticeMinutes: input.salon.minNoticeMinutes,
        masters: await loadMastersForDay(tx, { salon: input.salon, serviceId: service.id, date, masterId: input.masterId }),
      });
      const slot = slots.find((s) => s.start.getTime() === input.startsAt.getTime());
      if (!slot) throw new BookingError("SLOT_TAKEN");
      candidates = slot.masterIds;
    } else {
      if (!input.masterId) throw new BookingError("INVALID_INPUT");
      const [m] = await tx
        .select({ id: masters.id })
        .from(masters)
        .where(and(eq(masters.id, input.masterId), eq(masters.salonId, input.salon.id)));
      if (!m) throw new BookingError("NOT_FOUND");
      candidates = [m.id];
    }

    // "Any master": spread the load, least busy that day first.
    if (!input.masterId && candidates.length > 1) {
      const { start, end } = dayBoundsUtc(date, input.salon.timezone);
      const counts = await tx
        .select({ masterId: bookings.masterId, n: sql<number>`count(*)::int` })
        .from(bookings)
        .where(
          and(
            inArray(bookings.masterId, candidates),
            ne(bookings.status, "cancelled"),
            gt(bookings.startsAt, start),
            lt(bookings.startsAt, end),
          ),
        )
        .groupBy(bookings.masterId);
      const load = new Map(counts.map((c) => [c.masterId, c.n]));
      candidates = [...candidates].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0));
    }

    const client = await upsertClient(tx, input.salon.id, name, phone);

    for (const masterId of candidates) {
      try {
        const booking = await tx.transaction(async (sp) => {
          const [b] = await sp
            .insert(bookings)
            .values({
              salonId: input.salon.id,
              masterId,
              serviceId: service.id,
              clientId: client.id,
              startsAt: input.startsAt,
              endsAt,
              source: input.source,
              locale: input.locale,
              priceMinor: service.priceMinor,
              manageToken: randomToken(),
              note: input.note?.slice(0, 500) || null,
            })
            .returning();
          return b;
        });
        await enqueueForNewBooking(tx, booking, now);
        return booking;
      } catch (e) {
        if (pgCode(e) === EXCLUSION_VIOLATION) continue; // someone took it a moment ago; try next master
        throw e;
      }
    }
    throw new BookingError("SLOT_TAKEN");
  });
}

export async function findBookingByToken(db: DB, token: string) {
  if (!token || token.length > 100) return null;
  const [row] = await db
    .select({ booking: bookings, salon: salons, service: services, master: masters, client: clients })
    .from(bookings)
    .innerJoin(salons, eq(salons.id, bookings.salonId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(masters, eq(masters.id, bookings.masterId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(bookings.manageToken, token));
  return row ?? null;
}

export async function cancelBooking(
  db: DB,
  args: { bookingId: string; salonId: string; by: "client" | "salon"; now?: Date },
) {
  const now = args.now ?? new Date();
  return db.transaction(async (tx) => {
    const [b] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, args.bookingId), eq(bookings.salonId, args.salonId)))
      .for("update");
    if (!b) throw new BookingError("NOT_FOUND");
    if (b.status === "cancelled") return b;
    if (args.by === "client" && (b.status !== "booked" || b.startsAt <= now)) throw new BookingError("TOO_LATE");
    const [updated] = await tx
      .update(bookings)
      .set({ status: "cancelled", cancelledAt: now, cancelledBy: args.by })
      .where(eq(bookings.id, b.id))
      .returning();
    await enqueueCancellation(tx, b.id, args.by === "client", now);
    return updated;
  });
}

/**
 * Move a booking. Clients may only move to a slot the schedule offers;
 * the salon may move it anywhere that does not overlap (and may change the master).
 */
export async function rescheduleBooking(
  db: DB,
  args: {
    bookingId: string;
    salon: Salon;
    startsAt: Date;
    masterId?: string;
    by: "client" | "salon";
    now?: Date;
  },
) {
  const now = args.now ?? new Date();
  return db.transaction(async (tx) => {
    const [b] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, args.bookingId), eq(bookings.salonId, args.salon.id)))
      .for("update");
    if (!b) throw new BookingError("NOT_FOUND");
    if (b.status !== "booked") throw new BookingError("TOO_LATE");
    if (args.by === "client" && b.startsAt <= now) throw new BookingError("TOO_LATE");

    const duration = b.endsAt.getTime() - b.startsAt.getTime();
    const endsAt = new Date(args.startsAt.getTime() + duration);
    const masterId = args.by === "salon" && args.masterId ? args.masterId : b.masterId;

    if (args.by === "client") {
      const date = toLocalDate(args.startsAt, args.salon.timezone);
      if (!isBookableDate(args.salon, date, now)) throw new BookingError("OUTSIDE_HOURS");
      const [m] = await loadMastersForDay(tx, {
        salon: args.salon,
        serviceId: b.serviceId,
        date,
        masterId,
        ignoreBookingId: b.id,
      });
      const earliest = new Date(now.getTime() + args.salon.minNoticeMinutes * 60_000);
      if (!m || args.startsAt < earliest || !isMasterFree({ start: args.startsAt, end: endsAt }, m, date, args.salon.timezone))
        throw new BookingError("SLOT_TAKEN");
    } else {
      const [m] = await tx
        .select({ id: masters.id })
        .from(masters)
        .where(and(eq(masters.id, masterId), eq(masters.salonId, args.salon.id)));
      if (!m) throw new BookingError("NOT_FOUND");
    }

    try {
      const updated = await tx.transaction(async (sp) => {
        const [u] = await sp
          .update(bookings)
          .set({ startsAt: args.startsAt, endsAt, masterId })
          .where(eq(bookings.id, b.id))
          .returning();
        return u;
      });
      await enqueueReschedule(tx, updated, now);
      return updated;
    } catch (e) {
      if (pgCode(e) === EXCLUSION_VIOLATION) throw new BookingError("SLOT_TAKEN");
      throw e;
    }
  });
}

export async function setBookingStatus(
  db: DB,
  args: { bookingId: string; salonId: string; status: "booked" | "completed" | "no_show" },
) {
  try {
    const [u] = await db
      .update(bookings)
      .set({ status: args.status })
      .where(and(eq(bookings.id, args.bookingId), eq(bookings.salonId, args.salonId), ne(bookings.status, "cancelled")))
      .returning();
    if (!u) throw new BookingError("NOT_FOUND");
    return u;
  } catch (e) {
    if (pgCode(e) === EXCLUSION_VIOLATION) throw new BookingError("SLOT_TAKEN");
    throw e;
  }
}
