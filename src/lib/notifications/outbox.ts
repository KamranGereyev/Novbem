import { and, eq, inArray, lte, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { bookings, clients, masters, notifications, salons, services } from "@/db/schema";
import { getChannel } from "./channels";
import type { Locale, NotificationChannel } from "./types";
import { formatDateForMessage, formatTimeForMessage, renderMessage, type TemplateKind } from "./templates";
import { manageBookingUrl } from "@/lib/urls";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Executor = DB | Tx;

const HOUR = 3_600_000;

/** Queue the confirmation, both reminders and the master's notice for a new booking. */
export async function enqueueForNewBooking(db: Executor, booking: { id: string; startsAt: Date }, now = new Date()) {
  const rows: { bookingId: string; kind: TemplateKind; scheduledFor: Date }[] = [
    { bookingId: booking.id, kind: "client_confirmation", scheduledFor: now },
    { bookingId: booking.id, kind: "master_new_booking", scheduledFor: now },
  ];
  const r24 = new Date(booking.startsAt.getTime() - 24 * HOUR);
  const r2 = new Date(booking.startsAt.getTime() - 2 * HOUR);
  if (r24 > now) rows.push({ bookingId: booking.id, kind: "client_reminder_24h", scheduledFor: r24 });
  if (r2 > now) rows.push({ bookingId: booking.id, kind: "client_reminder_2h", scheduledFor: r2 });
  await db.insert(notifications).values(rows);
}

/** Drop pending reminders (after a cancel or a move). */
export async function skipPendingReminders(db: Executor, bookingId: string) {
  await db
    .update(notifications)
    .set({ status: "skipped" })
    .where(
      and(
        eq(notifications.bookingId, bookingId),
        eq(notifications.status, "pending"),
        inArray(notifications.kind, ["client_reminder_24h", "client_reminder_2h", "client_confirmation"]),
      ),
    );
}

export async function enqueueCancellation(db: Executor, bookingId: string, byClient: boolean, now = new Date()) {
  await skipPendingReminders(db, bookingId);
  const rows: { bookingId: string; kind: TemplateKind; scheduledFor: Date }[] = [
    { bookingId, kind: "master_cancelled", scheduledFor: now },
  ];
  // The client cancelled themselves and saw it on screen; tell them only when the salon cancels.
  if (!byClient) rows.push({ bookingId, kind: "client_cancelled", scheduledFor: now });
  await db.insert(notifications).values(rows);
}

/** After a move: fresh confirmation and reminders for the new time. */
export async function enqueueReschedule(db: Executor, booking: { id: string; startsAt: Date }, now = new Date()) {
  await skipPendingReminders(db, booking.id);
  await enqueueForNewBooking(db, booking, now);
}

/**
 * Send everything that is due. Called by the job endpoint (POST /api/cron/notifications)
 * every few minutes in production.
 */
export async function processDueNotifications(
  db: DB,
  opts: { now?: Date; channel?: NotificationChannel; limit?: number } = {},
) {
  const now = opts.now ?? new Date();
  const channel = opts.channel ?? getChannel();

  // Claim a batch so two job runs never send the same message twice.
  const claimed = await db.execute<{ id: string }>(sql`
    UPDATE ${notifications} SET attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM ${notifications}
      WHERE status = 'pending' AND scheduled_for <= ${now.toISOString()}::timestamptz
      ORDER BY scheduled_for
      LIMIT ${opts.limit ?? 100}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`);
  const ids = claimed.rows.map((r) => r.id);
  if (ids.length === 0) return { sent: 0, skipped: 0, failed: 0 };

  const rows = await db
    .select({
      n: notifications,
      booking: bookings,
      salon: salons,
      client: clients,
      master: masters,
      service: services,
    })
    .from(notifications)
    .innerJoin(bookings, eq(bookings.id, notifications.bookingId))
    .innerJoin(salons, eq(salons.id, bookings.salonId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(masters, eq(masters.id, bookings.masterId))
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .where(and(inArray(notifications.id, ids), lte(notifications.scheduledFor, now)));

  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const r of rows) {
    const kind = r.n.kind as TemplateKind;
    const toMaster = kind.startsWith("master_");
    const isReminder = kind === "client_reminder_24h" || kind === "client_reminder_2h";
    const recipient = toMaster ? r.master.phone : r.client.phone;
    const locale: Locale = toMaster ? "az" : r.booking.locale;

    if (!recipient || (isReminder && r.booking.status !== "booked")) {
      await db.update(notifications).set({ status: "skipped" }).where(eq(notifications.id, r.n.id));
      skipped++;
      continue;
    }

    const text = renderMessage(kind, locale, {
      salonName: r.salon.name,
      clientName: r.client.name,
      clientPhone: r.client.phone,
      serviceName: locale === "ru" ? r.service.nameRu : r.service.nameAz,
      masterName: r.master.name,
      date: formatDateForMessage(r.booking.startsAt, r.salon.timezone, locale),
      time: formatTimeForMessage(r.booking.startsAt, r.salon.timezone),
      manageUrl: manageBookingUrl(r.booking.manageToken, r.booking.locale),
    });

    const result = await channel.send({ to: recipient, text, locale });
    if (result.ok) {
      await db
        .update(notifications)
        .set({ status: "sent", sentAt: new Date(), channel: channel.name, error: null })
        .where(eq(notifications.id, r.n.id));
      sent++;
    } else {
      const giveUp = r.n.attempts + 1 >= 3;
      await db
        .update(notifications)
        .set({ status: giveUp ? "failed" : "pending", error: result.error, channel: channel.name })
        .where(eq(notifications.id, r.n.id));
      failed++;
    }
  }
  return { sent, skipped, failed };
}
