import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  smallint,
  primaryKey,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const subscriptionStatus = pgEnum("subscription_status", ["trial", "active", "past_due", "cancelled"]);
export const memberRole = pgEnum("member_role", ["owner", "master"]);
export const bookingStatus = pgEnum("booking_status", ["booked", "completed", "no_show", "cancelled"]);
export const bookingSource = pgEnum("booking_source", ["online", "manual"]);
export const notificationKind = pgEnum("notification_kind", [
  "client_confirmation",
  "client_reminder_24h",
  "client_reminder_2h",
  "client_cancelled",
  "master_new_booking",
  "master_cancelled",
]);
export const notificationStatus = pgEnum("notification_status", ["pending", "sent", "failed", "skipped"]);
export const localeEnum = pgEnum("locale", ["az", "ru"]);

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const salons = pgTable("salons", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  address: text("address"),
  timezone: text("timezone").notNull().default("Asia/Baku"),
  slotStepMinutes: smallint("slot_step_minutes").notNull().default(15),
  bookingHorizonDays: smallint("booking_horizon_days").notNull().default(30),
  minNoticeMinutes: smallint("min_notice_minutes").notNull().default(60),
  subscriptionStatus: subscriptionStatus("subscription_status").notNull().default("trial"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  paidUntil: timestamp("paid_until", { withTimezone: true }),
  createdAt: createdAt(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    /** sha256 of the cookie token; the raw token is never stored. */
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const masters = pgTable(
  "masters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("masters_salon_idx").on(t.salonId)],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    /** Set when role = master: the master record this login belongs to. */
    masterId: uuid("master_id").references(() => masters.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("memberships_user_salon_uq").on(t.userId, t.salonId)],
);

export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    nameAz: text("name_az").notNull(),
    nameRu: text("name_ru").notNull(),
    durationMinutes: smallint("duration_minutes").notNull(),
    /** Price in qəpik (1 AZN = 100 qəpik). Null = price not set yet. */
    priceMinor: integer("price_minor"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("services_salon_idx").on(t.salonId),
    check("services_duration_chk", sql`${t.durationMinutes} > 0 AND ${t.durationMinutes} <= 600`),
  ],
);

export const masterServices = pgTable(
  "master_services",
  {
    masterId: uuid("master_id")
      .notNull()
      .references(() => masters.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.masterId, t.serviceId] })],
);

/** Weekly schedule in the salon's local wall-clock time. Several rows per weekday = breaks. */
export const workingHours = pgTable(
  "working_hours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    masterId: uuid("master_id")
      .notNull()
      .references(() => masters.id, { onDelete: "cascade" }),
    /** ISO weekday: 1 = Monday … 7 = Sunday. */
    weekday: smallint("weekday").notNull(),
    startMinute: smallint("start_minute").notNull(),
    endMinute: smallint("end_minute").notNull(),
  },
  (t) => [
    index("working_hours_master_idx").on(t.masterId),
    check("working_hours_weekday_chk", sql`${t.weekday} BETWEEN 1 AND 7`),
    check(
      "working_hours_range_chk",
      sql`${t.startMinute} >= 0 AND ${t.endMinute} <= 1440 AND ${t.startMinute} < ${t.endMinute}`,
    ),
  ],
);

/** Days off, vacations and blocked hours of one master. */
export const timeOff = pgTable(
  "time_off",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    masterId: uuid("master_id")
      .notNull()
      .references(() => masters.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("time_off_master_idx").on(t.masterId, t.startsAt),
    check("time_off_range_chk", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** E.164, e.g. +994501234567 */
    phone: text("phone").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("clients_salon_phone_uq").on(t.salonId, t.phone)],
);

/**
 * Bookings. Overlaps for one master are rejected by the database itself:
 * see the exclusion constraint "bookings_no_overlap" in drizzle/0001_booking_exclusion.sql.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    salonId: uuid("salon_id")
      .notNull()
      .references(() => salons.id, { onDelete: "cascade" }),
    masterId: uuid("master_id")
      .notNull()
      .references(() => masters.id, { onDelete: "restrict" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("booked"),
    source: bookingSource("source").notNull(),
    /** Language the client booked in; used for messages to the client. */
    locale: localeEnum("locale").notNull().default("az"),
    priceMinor: integer("price_minor"),
    /** Random token in the client's cancel/reschedule link. Also needed to put the link in reminders. */
    manageToken: text("manage_token").notNull().unique(),
    note: text("note"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelledBy: text("cancelled_by"),
    createdAt: createdAt(),
  },
  (t) => [
    index("bookings_salon_time_idx").on(t.salonId, t.startsAt),
    index("bookings_master_time_idx").on(t.masterId, t.startsAt),
    index("bookings_client_idx").on(t.clientId),
    check("bookings_range_chk", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

/** Outbox of messages. A channel (log now, WhatsApp later) sends the due ones. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    kind: notificationKind("kind").notNull(),
    status: notificationStatus("status").notNull().default("pending"),
    channel: text("channel"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    attempts: smallint("attempts").notNull().default(0),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [
    index("notifications_due_idx").on(t.status, t.scheduledFor),
    index("notifications_booking_idx").on(t.bookingId),
  ],
);

export type Salon = typeof salons.$inferSelect;
export type Master = typeof masters.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type WorkingHour = typeof workingHours.$inferSelect;
