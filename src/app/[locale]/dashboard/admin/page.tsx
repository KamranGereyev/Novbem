import { desc, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { getDb } from "@/db";
import { bookings, memberships, salons, users } from "@/db/schema";
import { getMember, isPlatformAdmin } from "@/lib/auth";
import { toLocalDate } from "@/lib/time";
import { formatInstantDayMonth } from "@/lib/client-dates";
import { salonBookingUrl } from "@/lib/urls";
import { adminUpdateSalonAction } from "@/actions/dashboard";
import { FormNotice } from "@/components/AuthShell";

const STATUSES = ["trial", "active", "past_due", "cancelled"] as const;

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const sp = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  if (!isPlatformAdmin(m.user.email)) notFound();
  const t = await getTranslations();
  const db = getDb();
  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
  const rows = await db
    .select({
      salon: salons,
      owner: sql<string | null>`(
        select ${users.email} from ${memberships} join ${users} on ${users.id} = ${memberships.userId}
        where ${memberships.salonId} = ${salons.id} and ${memberships.role} = 'owner' limit 1)`,
      recent: sql<number>`(
        select count(*)::int from ${bookings}
        where ${bookings.salonId} = ${salons.id} and ${bookings.createdAt} >= ${since})`,
    })
    .from(salons)
    .orderBy(desc(salons.createdAt));
  const tz = "Asia/Baku";
  const day = (d: Date | null) => (d ? formatInstantDayMonth(d, tz, locale) : "—");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <h1 className="h-display text-2xl">{t("admin.title")}</h1>
      <FormNotice message={sp.saved ? t("common.saved") : null} />
      {rows.length === 0 && <p className="panel p-4 text-mute">{t("admin.noSalons")}</p>}
      <ul className="space-y-3">
        {rows.map(({ salon: s, owner, recent }) => (
          <li key={s.id} className="panel p-4">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h2 className="text-lg font-semibold">{s.name}</h2>
              <a href={salonBookingUrl(s.slug, locale)} className="text-sm text-teal underline underline-offset-4">
                {t("admin.openBooking")}
              </a>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-mute">{t("admin.owner")}</dt>
                <dd className="truncate">{owner ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-mute">{t("admin.created")}</dt>
                <dd>{day(s.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-mute">{t("admin.trialEnds")}</dt>
                <dd>{day(s.trialEndsAt)}</dd>
              </div>
              <div>
                <dt className="text-mute">{t("admin.bookings30")}</dt>
                <dd>{recent}</dd>
              </div>
            </dl>
            <form action={adminUpdateSalonAction} className="mt-3 flex flex-wrap items-end gap-2">
              <input type="hidden" name="salonId" value={s.id} />
              <div>
                <label className="label text-xs" htmlFor={`st-${s.id}`}>
                  {t("admin.status")}
                </label>
                <select id={`st-${s.id}`} name="status" defaultValue={s.subscriptionStatus} className="field">
                  {STATUSES.map((x) => (
                    <option key={x} value={x}>
                      {t(`admin.subscription.${x}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label text-xs" htmlFor={`pu-${s.id}`}>
                  {t("admin.paidUntil")}
                </label>
                <input
                  id={`pu-${s.id}`}
                  type="date"
                  name="paidUntil"
                  defaultValue={s.paidUntil ? toLocalDate(s.paidUntil, tz) : ""}
                  className="field"
                />
              </div>
              <button className="btn-ghost">{t("admin.save")}</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
