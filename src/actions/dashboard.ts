"use server";
import { and, eq, gt, lt, ne } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { redirect } from "@/i18n/navigation";
import { getDb } from "@/db";
import {
  bookings,
  clients,
  masterServices,
  masters,
  memberships,
  salons,
  services,
  timeOff,
  users,
  workingHours,
} from "@/db/schema";
import { getMember, hashPassword, isPlatformAdmin, type MemberContext } from "@/lib/auth";
import { BookingError, cancelBooking, createBooking, rescheduleBooking, setBookingStatus } from "@/lib/booking";
import { addDays, hhmmToMinutes, isLocalDate, wallClockToUtc } from "@/lib/time";
import { normalizePhone } from "@/lib/phone";
import { parseAzn } from "@/lib/money";
import { isValidSlug } from "@/lib/slug";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const UUID = /^[0-9a-f-]{36}$/i;

async function member(): Promise<{ m: MemberContext; locale: "az" | "ru" }> {
  const locale = (await getLocale()) as "az" | "ru";
  const m = await getMember();
  if (!m) return redirect({ href: "/login", locale });
  return { m, locale };
}

async function owner() {
  const ctx = await member();
  if (!ctx.m.isOwner) return redirect({ href: "/dashboard", locale: ctx.locale });
  return ctx;
}

function codeOf(e: unknown): string {
  if (e instanceof BookingError) return e.code;
  console.error(e);
  return "generic";
}

/** Owner may edit any master of the salon; a master only themselves. */
async function canEditMaster(m: MemberContext, masterId: string) {
  if (!UUID.test(masterId)) return false;
  if (!m.isOwner) return m.masterId === masterId;
  const [row] = await getDb()
    .select({ id: masters.id })
    .from(masters)
    .where(and(eq(masters.id, masterId), eq(masters.salonId, m.salon.id)));
  return !!row;
}

// ---------- bookings ----------

export async function createManualBookingAction(form: FormData) {
  const { m, locale } = await member();
  const serviceId = str(form, "serviceId");
  const masterId = m.isOwner ? str(form, "masterId") : m.masterId!;
  const date = str(form, "date");
  const time = str(form, "customTime") || str(form, "time");
  const minutes = hhmmToMinutes(time);
  const back = (error: string) => {
    const q = new URLSearchParams({
      error,
      date,
      serviceId,
      masterId,
      clientName: str(form, "clientName"),
      clientPhone: str(form, "clientPhone"),
    });
    return redirect({ href: `/dashboard/bookings/new?${q}`, locale });
  };
  if (!UUID.test(serviceId) || !UUID.test(masterId) || !isLocalDate(date) || minutes === null) return back("INVALID_INPUT");
  const startsAt = wallClockToUtc(date, minutes, m.salon.timezone);
  if (!startsAt) return back("INVALID_INPUT");
  let bookingId: string;
  try {
    const b = await createBooking(getDb(), {
      salon: m.salon,
      serviceId,
      masterId,
      startsAt,
      clientName: str(form, "clientName"),
      clientPhone: str(form, "clientPhone"),
      note: str(form, "note") || null,
      locale: str(form, "clientLocale") === "ru" ? "ru" : "az",
      source: "manual",
    });
    bookingId = b.id;
  } catch (e) {
    return back(codeOf(e));
  }
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/bookings/${bookingId}?created=1`, locale });
}

export async function setStatusAction(form: FormData) {
  const { m, locale } = await member();
  const id = str(form, "bookingId");
  const status = str(form, "status");
  if (!["booked", "completed", "no_show"].includes(status)) return;
  if (!(await ownsBooking(m, id))) return redirect({ href: "/dashboard", locale });
  try {
    await setBookingStatus(getDb(), { bookingId: id, salonId: m.salon.id, status: status as "booked" });
  } catch (e) {
    return redirect({ href: `/dashboard/bookings/${id}?error=${codeOf(e)}`, locale });
  }
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/bookings/${id}`, locale });
}

export async function cancelBookingAction(form: FormData) {
  const { m, locale } = await member();
  const id = str(form, "bookingId");
  if (!(await ownsBooking(m, id))) return redirect({ href: "/dashboard", locale });
  try {
    await cancelBooking(getDb(), { bookingId: id, salonId: m.salon.id, by: "salon" });
  } catch (e) {
    return redirect({ href: `/dashboard/bookings/${id}?error=${codeOf(e)}`, locale });
  }
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/bookings/${id}`, locale });
}

export async function moveBookingAction(form: FormData) {
  const { m, locale } = await member();
  const id = str(form, "bookingId");
  const date = str(form, "date");
  const minutes = hhmmToMinutes(str(form, "time"));
  const masterId = m.isOwner ? str(form, "masterId") : m.masterId!;
  if (!(await ownsBooking(m, id))) return redirect({ href: "/dashboard", locale });
  const startsAt = isLocalDate(date) && minutes !== null ? wallClockToUtc(date, minutes, m.salon.timezone) : null;
  if (!startsAt || !UUID.test(masterId)) return redirect({ href: `/dashboard/bookings/${id}?error=INVALID_INPUT`, locale });
  try {
    await rescheduleBooking(getDb(), { bookingId: id, salon: m.salon, startsAt, masterId, by: "salon" });
  } catch (e) {
    return redirect({ href: `/dashboard/bookings/${id}?error=${codeOf(e)}`, locale });
  }
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/bookings/${id}?moved=1`, locale });
}

async function ownsBooking(m: MemberContext, id: string) {
  if (!UUID.test(id)) return false;
  const [b] = await getDb()
    .select({ masterId: bookings.masterId })
    .from(bookings)
    .where(and(eq(bookings.id, id), eq(bookings.salonId, m.salon.id)));
  return !!b && (m.isOwner || b.masterId === m.masterId);
}

// ---------- settings (owner) ----------

export async function updateSalonAction(form: FormData) {
  const { m, locale } = await owner();
  const name = str(form, "name").slice(0, 80);
  const slug = str(form, "slug").toLowerCase();
  const phoneRaw = str(form, "phone");
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  const step = Number(str(form, "slotStepMinutes"));
  const notice = Number(str(form, "minNoticeMinutes"));
  const horizon = Number(str(form, "bookingHorizonDays"));
  if (
    !name ||
    !isValidSlug(slug) ||
    (phoneRaw && !phone) ||
    ![5, 10, 15, 20, 30, 60].includes(step) ||
    !Number.isInteger(notice) ||
    notice < 0 ||
    notice > 2880 ||
    !Number.isInteger(horizon) ||
    horizon < 1 ||
    horizon > 120
  ) {
    return redirect({ href: "/dashboard/settings?error=invalid#salon", locale });
  }
  const db = getDb();
  const [taken] = await db
    .select({ id: salons.id })
    .from(salons)
    .where(and(eq(salons.slug, slug), ne(salons.id, m.salon.id)));
  if (taken) return redirect({ href: "/dashboard/settings?error=slugTaken#salon", locale });
  await db
    .update(salons)
    .set({
      name,
      slug,
      phone,
      address: str(form, "address").slice(0, 200) || null,
      slotStepMinutes: step,
      minNoticeMinutes: notice,
      bookingHorizonDays: horizon,
    })
    .where(eq(salons.id, m.salon.id));
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: "/dashboard/settings?saved=salon#salon", locale });
}

export async function saveServiceAction(form: FormData) {
  const { m, locale } = await owner();
  const id = str(form, "id");
  const nameAz = str(form, "nameAz").slice(0, 80);
  const nameRu = str(form, "nameRu").slice(0, 80) || nameAz;
  const duration = Number(str(form, "durationMinutes"));
  const price = parseAzn(str(form, "price"));
  if (!nameAz || !Number.isInteger(duration) || duration < 5 || duration > 600 || price === undefined) {
    return redirect({ href: "/dashboard/settings?error=invalid#services", locale });
  }
  const db = getDb();
  const values = { nameAz, nameRu, durationMinutes: duration, priceMinor: price, active: form.get("active") === "on" };
  if (id) {
    if (!UUID.test(id)) return;
    await db
      .update(services)
      .set(values)
      .where(and(eq(services.id, id), eq(services.salonId, m.salon.id)));
  } else {
    const [svc] = await db
      .insert(services)
      .values({ ...values, active: true, salonId: m.salon.id, sortOrder: Date.now() % 1_000_000 })
      .returning();
    // A new service is done by every active master until the owner says otherwise.
    const ms = await db
      .select({ id: masters.id })
      .from(masters)
      .where(and(eq(masters.salonId, m.salon.id), eq(masters.active, true)));
    if (ms.length) await db.insert(masterServices).values(ms.map((x) => ({ masterId: x.id, serviceId: svc.id })));
  }
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: "/dashboard/settings?saved=services#services", locale });
}

export async function saveMasterAction(form: FormData) {
  const { m, locale } = await owner();
  const id = str(form, "id");
  const name = str(form, "name").slice(0, 60);
  const phoneRaw = str(form, "phone");
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (!name || (phoneRaw && !phone)) return redirect({ href: "/dashboard/settings?error=invalid#masters", locale });
  const db = getDb();
  const salonServiceIds = (await db.select({ id: services.id }).from(services).where(eq(services.salonId, m.salon.id))).map(
    (s) => s.id,
  );
  const chosen = form
    .getAll("serviceIds")
    .map(String)
    .filter((s) => salonServiceIds.includes(s));

  await db.transaction(async (tx) => {
    let masterId = id;
    if (id) {
      if (!UUID.test(id)) return;
      const [updated] = await tx
        .update(masters)
        .set({ name, phone, active: form.get("active") === "on" })
        .where(and(eq(masters.id, id), eq(masters.salonId, m.salon.id)))
        .returning();
      if (!updated) return;
      await tx.delete(masterServices).where(eq(masterServices.masterId, id));
    } else {
      const [created] = await tx
        .insert(masters)
        .values({ salonId: m.salon.id, name, phone, sortOrder: Date.now() % 1_000_000 })
        .returning();
      masterId = created.id;
      // Copy a typical week from the salon's first master so the new master is bookable at once.
      const [first] = await tx
        .select({ id: masters.id })
        .from(masters)
        .where(and(eq(masters.salonId, m.salon.id), ne(masters.id, created.id)))
        .limit(1);
      if (first) {
        const hours = await tx.select().from(workingHours).where(eq(workingHours.masterId, first.id));
        if (hours.length)
          await tx.insert(workingHours).values(
            hours.map((h) => ({ masterId: created.id, weekday: h.weekday, startMinute: h.startMinute, endMinute: h.endMinute })),
          );
      }
    }
    const ids = id ? chosen : chosen.length ? chosen : salonServiceIds;
    if (ids.length) await tx.insert(masterServices).values(ids.map((serviceId) => ({ masterId, serviceId })));
  });
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: "/dashboard/settings?saved=masters#masters", locale });
}

export async function createMasterLoginAction(form: FormData) {
  const { m, locale } = await owner();
  const masterId = str(form, "masterId");
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!(await canEditMaster(m, masterId)) || !/^\S+@\S+\.\S+$/.test(email) || password.length < 8) {
    return redirect({ href: "/dashboard/settings?error=invalid#masters", locale });
  }
  const db = getDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return redirect({ href: "/dashboard/settings?error=emailTaken#masters", locale });
  const [master] = await db.select().from(masters).where(eq(masters.id, masterId));
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    const [u] = await tx.insert(users).values({ email, name: master.name, passwordHash }).returning();
    await tx.insert(memberships).values({ userId: u.id, salonId: m.salon.id, role: "master", masterId });
  });
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: "/dashboard/settings?saved=masters#masters", locale });
}

// ---------- schedule (owner for anyone, master for themselves) ----------

export async function saveWeeklyHoursAction(form: FormData) {
  const { m, locale } = await member();
  const masterId = str(form, "masterId");
  if (!(await canEditMaster(m, masterId))) return redirect({ href: "/dashboard/schedule", locale });
  const rows: { masterId: string; weekday: number; startMinute: number; endMinute: number }[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    for (let i = 0; i < 2; i++) {
      const from = str(form, `d${weekday}_${i}_from`);
      const to = str(form, `d${weekday}_${i}_to`);
      if (!from && !to) continue;
      const s = hhmmToMinutes(from);
      const e = to === "00:00" ? 1440 : hhmmToMinutes(to);
      if (s === null || e === null || s >= e) {
        return redirect({ href: `/dashboard/schedule?master=${masterId}&error=range`, locale });
      }
      rows.push({ masterId, weekday, startMinute: s, endMinute: e });
    }
  }
  // Intervals of one day must not overlap each other.
  for (let weekday = 1; weekday <= 7; weekday++) {
    const day = rows.filter((r) => r.weekday === weekday).sort((a, b) => a.startMinute - b.startMinute);
    for (let i = 1; i < day.length; i++)
      if (day[i].startMinute < day[i - 1].endMinute)
        return redirect({ href: `/dashboard/schedule?master=${masterId}&error=range`, locale });
  }
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.delete(workingHours).where(eq(workingHours.masterId, masterId));
    if (rows.length) await tx.insert(workingHours).values(rows);
  });
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/schedule?master=${masterId}&saved=hours`, locale });
}

export async function addTimeOffAction(form: FormData) {
  const { m, locale } = await member();
  const masterId = str(form, "masterId");
  if (!(await canEditMaster(m, masterId))) return redirect({ href: "/dashboard/schedule", locale });
  const fromDate = str(form, "fromDate");
  const toDate = str(form, "toDate") || fromDate;
  const fromTime = str(form, "fromTime");
  const toTime = str(form, "toTime");
  const tz = m.salon.timezone;
  const bad = () => redirect({ href: `/dashboard/schedule?master=${masterId}&error=range#timeoff`, locale });
  if (!isLocalDate(fromDate) || !isLocalDate(toDate) || toDate < fromDate) return bad();
  const fm = fromTime ? hhmmToMinutes(fromTime) : 0;
  const tm = toTime ? hhmmToMinutes(toTime) : null;
  if (fm === null || (toTime && tm === null)) return bad();
  const startsAt = wallClockToUtc(fromDate, fm, tz);
  const endsAt = tm === null ? wallClockToUtc(addDays(toDate, 1), 0, tz) : wallClockToUtc(toDate, tm, tz);
  if (!startsAt || !endsAt || endsAt <= startsAt) return bad();

  const db = getDb();
  await db.insert(timeOff).values({ masterId, startsAt, endsAt, note: str(form, "note").slice(0, 120) || null });
  // Existing bookings are not cancelled automatically; tell the user how many overlap.
  const overlapping = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.masterId, masterId),
        eq(bookings.status, "booked"),
        lt(bookings.startsAt, endsAt),
        gt(bookings.endsAt, startsAt),
      ),
    );
  revalidatePath("/[locale]/dashboard", "layout");
  const extra = overlapping.length ? `&conflicts=${overlapping.length}` : "";
  return redirect({ href: `/dashboard/schedule?master=${masterId}&saved=timeoff${extra}#timeoff`, locale });
}

export async function deleteTimeOffAction(form: FormData) {
  const { m, locale } = await member();
  const id = str(form, "id");
  if (!UUID.test(id)) return;
  const db = getDb();
  const [row] = await db.select().from(timeOff).where(eq(timeOff.id, id));
  if (!row || !(await canEditMaster(m, row.masterId))) return redirect({ href: "/dashboard/schedule", locale });
  await db.delete(timeOff).where(eq(timeOff.id, id));
  revalidatePath("/[locale]/dashboard", "layout");
  return redirect({ href: `/dashboard/schedule?master=${row.masterId}#timeoff`, locale });
}

// ---------- clients ----------

export async function saveClientNotesAction(form: FormData) {
  const { m, locale } = await owner();
  const id = str(form, "id");
  if (!UUID.test(id)) return redirect({ href: "/dashboard/clients", locale });
  await getDb()
    .update(clients)
    .set({ notes: str(form, "notes").slice(0, 2000) || null })
    .where(and(eq(clients.id, id), eq(clients.salonId, m.salon.id)));
  return redirect({ href: `/dashboard/clients/${id}?saved=1`, locale });
}

// ---------- platform admin ----------

export async function adminUpdateSalonAction(form: FormData) {
  const locale = (await getLocale()) as "az" | "ru";
  const m = await getMember();
  if (!m || !isPlatformAdmin(m.user.email)) return redirect({ href: "/dashboard", locale });
  const id = str(form, "salonId");
  const status = str(form, "status");
  const paidUntil = str(form, "paidUntil");
  if (!UUID.test(id) || !["trial", "active", "past_due", "cancelled"].includes(status)) return;
  if (paidUntil && !isLocalDate(paidUntil)) return;
  await getDb()
    .update(salons)
    .set({
      subscriptionStatus: status as "trial",
      paidUntil: paidUntil ? wallClockToUtc(paidUntil, 0, "Asia/Baku") : null,
    })
    .where(eq(salons.id, id));
  revalidatePath("/[locale]/dashboard/admin", "page");
  return redirect({ href: "/dashboard/admin?saved=1", locale });
}
