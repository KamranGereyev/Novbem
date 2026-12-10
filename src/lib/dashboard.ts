import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, lt, or, sql } from "drizzle-orm";
import type { DB } from "@/db";
import {
  bookings,
  clients,
  masterServices,
  masters,
  memberships,
  services,
  timeOff,
  users,
  workingHours,
} from "@/db/schema";
import type { MemberContext } from "./auth";
import { dayBoundsUtc, addDays, type LocalDate } from "./time";

/** Masters the member may see: all for the owner, only their own for a master. */
export async function visibleMasters(db: DB, m: MemberContext, includeInactive = false) {
  return db
    .select()
    .from(masters)
    .where(
      and(
        eq(masters.salonId, m.salon.id),
        m.isOwner ? undefined : eq(masters.id, m.masterId!),
        includeInactive ? undefined : eq(masters.active, true),
      ),
    )
    .orderBy(asc(masters.sortOrder), asc(masters.name));
}

export async function bookingsInRange(db: DB, m: MemberContext, from: Date, to: Date, masterIds: string[]) {
  if (masterIds.length === 0) return [];
  return db
    .select({ booking: bookings, client: clients, service: services })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(
      and(
        eq(bookings.salonId, m.salon.id),
        inArray(bookings.masterId, masterIds),
        lt(bookings.startsAt, to),
        gte(bookings.endsAt, from),
      ),
    )
    .orderBy(asc(bookings.startsAt));
}

export async function dayContext(db: DB, m: MemberContext, date: LocalDate) {
  const ms = await visibleMasters(db, m);
  const ids = ms.map((x) => x.id);
  const { start, end } = dayBoundsUtc(date, m.salon.timezone);
  const [list, hours, offs] = await Promise.all([
    bookingsInRange(db, m, start, end, ids),
    ids.length ? db.select().from(workingHours).where(inArray(workingHours.masterId, ids)) : Promise.resolve([]),
    ids.length
      ? db
          .select()
          .from(timeOff)
          .where(and(inArray(timeOff.masterId, ids), lt(timeOff.startsAt, end), gte(timeOff.endsAt, start)))
      : Promise.resolve([]),
  ]);
  return { masters: ms, bookings: list, hours, timeOff: offs, start, end };
}

export async function weekContext(db: DB, m: MemberContext, monday: LocalDate) {
  const ms = await visibleMasters(db, m);
  const { start } = dayBoundsUtc(monday, m.salon.timezone);
  const { end } = dayBoundsUtc(addDays(monday, 6), m.salon.timezone);
  const list = await bookingsInRange(
    db,
    m,
    start,
    end,
    ms.map((x) => x.id),
  );
  return { masters: ms, bookings: list };
}

export async function bookingForMember(db: DB, m: MemberContext, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db
    .select({ booking: bookings, client: clients, service: services, master: masters })
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(masters, eq(masters.id, bookings.masterId))
    .where(
      and(
        eq(bookings.id, id),
        eq(bookings.salonId, m.salon.id),
        m.isOwner ? undefined : eq(bookings.masterId, m.masterId!),
      ),
    );
  return row ?? null;
}

export async function clientStats(db: DB, salonId: string, clientId: string) {
  const [row] = await db
    .select({
      visits: sql<number>`count(*) filter (where ${bookings.status} = 'completed')::int`,
      noShows: sql<number>`count(*) filter (where ${bookings.status} = 'no_show')::int`,
    })
    .from(bookings)
    .where(and(eq(bookings.salonId, salonId), eq(bookings.clientId, clientId)));
  return row ?? { visits: 0, noShows: 0 };
}

export async function listClients(db: DB, salonId: string, q: string) {
  const term = q.trim();
  const digits = term.replace(/\D/g, "");
  return db
    .select({
      client: clients,
      total: sql<number>`count(${bookings.id})::int`,
      visits: sql<number>`count(${bookings.id}) filter (where ${bookings.status} = 'completed')::int`,
      noShows: sql<number>`count(${bookings.id}) filter (where ${bookings.status} = 'no_show')::int`,
      last: sql<Date | null>`max(${bookings.startsAt})`,
    })
    .from(clients)
    .leftJoin(bookings, eq(bookings.clientId, clients.id))
    .where(
      and(
        eq(clients.salonId, salonId),
        term
          ? or(ilike(clients.name, `%${term}%`), digits.length >= 3 ? ilike(clients.phone, `%${digits}%`) : undefined)
          : undefined,
      ),
    )
    .groupBy(clients.id)
    .orderBy(desc(sql`max(${bookings.startsAt})`))
    .limit(200);
}

export async function clientHistory(db: DB, salonId: string, clientId: string) {
  return db
    .select({ booking: bookings, service: services, master: masters })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(masters, eq(masters.id, bookings.masterId))
    .where(and(eq(bookings.salonId, salonId), eq(bookings.clientId, clientId)))
    .orderBy(desc(bookings.startsAt));
}

export async function settingsData(db: DB, salonId: string) {
  const [svc, ms] = await Promise.all([
    db.select().from(services).where(eq(services.salonId, salonId)).orderBy(asc(services.sortOrder), asc(services.createdAt)),
    db.select().from(masters).where(eq(masters.salonId, salonId)).orderBy(asc(masters.sortOrder), asc(masters.createdAt)),
  ]);
  const ids = ms.map((m) => m.id);
  const [links, logins] = await Promise.all([
    ids.length ? db.select().from(masterServices).where(inArray(masterServices.masterId, ids)) : Promise.resolve([]),
    ids.length
      ? db
          .select({ masterId: memberships.masterId, email: users.email })
          .from(memberships)
          .innerJoin(users, eq(users.id, memberships.userId))
          .where(and(eq(memberships.salonId, salonId), inArray(memberships.masterId, ids)))
      : Promise.resolve([]),
  ]);
  return { services: svc, masters: ms, links, logins };
}

export async function weekStats(db: DB, salonId: string, from: Date, to: Date, masterId?: string | null) {
  const rows = await db
    .select({
      masterId: bookings.masterId,
      total: sql<number>`count(*) filter (where ${bookings.status} <> 'cancelled')::int`,
      online: sql<number>`count(*) filter (where ${bookings.status} <> 'cancelled' and ${bookings.source} = 'online')::int`,
      manual: sql<number>`count(*) filter (where ${bookings.status} <> 'cancelled' and ${bookings.source} = 'manual')::int`,
      completed: sql<number>`count(*) filter (where ${bookings.status} = 'completed')::int`,
      noShow: sql<number>`count(*) filter (where ${bookings.status} = 'no_show')::int`,
      cancelled: sql<number>`count(*) filter (where ${bookings.status} = 'cancelled')::int`,
    })
    .from(bookings)
    .where(
      and(
        eq(bookings.salonId, salonId),
        gte(bookings.startsAt, from),
        lt(bookings.startsAt, to),
        masterId ? eq(bookings.masterId, masterId) : undefined,
      ),
    )
    .groupBy(bookings.masterId);
  return rows;
}
