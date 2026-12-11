import { and, asc, eq, gt } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { getDb } from "@/db";
import { timeOff, workingHours } from "@/db/schema";
import { getMember } from "@/lib/auth";
import { visibleMasters } from "@/lib/dashboard";
import { minutesToHHMM } from "@/lib/time";
import { formatClock, formatInstantDayMonth } from "@/lib/client-dates";
import { addTimeOffAction, deleteTimeOffAction, saveWeeklyHoursAction } from "@/actions/dashboard";
import { Link } from "@/i18n/navigation";
import { FormError, FormNotice } from "@/components/AuthShell";

const hhmm = (m: number) => (m >= 1440 ? "00:00" : minutesToHHMM(m));

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ master?: string; error?: string; saved?: string; conflicts?: string }>;
}) {
  const sp = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  const t = await getTranslations();
  const db = getDb();
  const list = await visibleMasters(db, m, true);
  if (list.length === 0) {
    return <p className="panel p-4 text-mute">{t("schedule.noMasters")}</p>;
  }
  const master = list.find((x) => x.id === sp.master) ?? list[0];
  const tz = m.salon.timezone;

  const [hours, offs] = await Promise.all([
    db.select().from(workingHours).where(eq(workingHours.masterId, master.id)).orderBy(asc(workingHours.weekday), asc(workingHours.startMinute)),
    db
      .select()
      .from(timeOff)
      .where(and(eq(timeOff.masterId, master.id), gt(timeOff.endsAt, new Date())))
      .orderBy(asc(timeOff.startsAt)),
  ]);

  const conflicts = Number(sp.conflicts ?? 0);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="h-display text-2xl">{t("schedule.title")}</h1>

      {list.length > 1 && (
        <nav aria-label={t("schedule.masterSelect")} className="flex flex-wrap gap-2">
          {list.map((x) => (
            <Link
              key={x.id}
              href={`/dashboard/schedule?master=${x.id}`}
              aria-current={x.id === master.id ? "page" : undefined}
              className={`min-h-10 rounded-full border px-4 py-2 text-sm ${
                x.id === master.id ? "border-ink bg-ink text-white" : "border-line bg-card hover:border-ink"
              } ${x.active ? "" : "opacity-60"}`}
            >
              {x.name}
            </Link>
          ))}
        </nav>
      )}

      <FormError message={sp.error === "range" ? t("schedule.invalidRange") : null} />
      <FormNotice message={sp.saved ? t("common.saved") : null} />
      {conflicts > 0 && (
        <p role="status" className="rounded-lg bg-brass-soft px-3 py-2 text-sm text-brass-deep">
          {t("schedule.conflictWarning", { count: conflicts })}
        </p>
      )}

      <section className="panel p-4">
        <h2 className="text-lg font-semibold">{t("schedule.weekly")}</h2>
        <p className="mb-4 mt-1 text-sm text-mute">{t("schedule.weeklyHint")}</p>
        <form action={saveWeeklyHoursAction} className="space-y-1">
          <input type="hidden" name="masterId" value={master.id} />
          {[1, 2, 3, 4, 5, 6, 7].map((wd) => {
            const day = hours.filter((h) => h.weekday === wd);
            return (
              <fieldset key={wd} className="grid grid-cols-1 items-start gap-1.5 border-b border-line py-3 last:border-0 sm:grid-cols-[9rem_1fr] sm:gap-2 sm:py-2">
                <legend className="sr-only">{t(`weekdays.${wd}`)}</legend>
                <span aria-hidden className="text-sm font-medium sm:pt-2.5">
                  {t(`weekdays.${wd}`)}
                  {day.length === 0 && <span className="ml-2 text-xs font-normal text-mute sm:ml-0 sm:block">{t("schedule.dayOff")}</span>}
                </span>
                <div className="space-y-2">
                  {[0, 1].map((i) => (
                    <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:flex">
                      <input
                        type="time"
                        step={300}
                        name={`d${wd}_${i}_from`}
                        defaultValue={day[i] ? hhmm(day[i].startMinute) : ""}
                        aria-label={`${t(`weekdays.${wd}`)} ${i + 1}: ${t("schedule.from")}`}
                        className="field sm:w-36"
                      />
                      <span className="text-mute">–</span>
                      <input
                        type="time"
                        step={300}
                        name={`d${wd}_${i}_to`}
                        defaultValue={day[i] ? hhmm(day[i].endMinute) : ""}
                        aria-label={`${t(`weekdays.${wd}`)} ${i + 1}: ${t("schedule.to")}`}
                        className="field sm:w-36"
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            );
          })}
          <div className="pt-3">
            <button className="btn-primary">{t("common.save")}</button>
          </div>
        </form>
      </section>

      <section id="timeoff" className="panel p-4">
        <h2 className="text-lg font-semibold">{t("schedule.timeOff")}</h2>
        <p className="mb-4 mt-1 text-sm text-mute">{t("schedule.timeOffHint")}</p>
        {offs.length === 0 ? (
          <p className="mb-4 text-sm text-mute">{t("schedule.noTimeOff")}</p>
        ) : (
          <ul className="mb-4 divide-y divide-line rounded-lg border border-line">
            {offs.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="flex-1">
                  {formatInstantDayMonth(o.startsAt, tz, locale)} {formatClock(o.startsAt, tz)} –{" "}
                  {formatInstantDayMonth(o.endsAt, tz, locale)} {formatClock(o.endsAt, tz)}
                  {o.note && <span className="block text-mute">{o.note}</span>}
                </span>
                <form action={deleteTimeOffAction}>
                  <input type="hidden" name="id" value={o.id} />
                  <button className="btn-ghost min-h-9 px-3 text-sm">{t("common.delete")}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
        <form action={addTimeOffAction} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="masterId" value={master.id} />
          <div>
            <label className="label" htmlFor="to-fd">{t("schedule.fromDate")}</label>
            <input id="to-fd" type="date" name="fromDate" required className="field" />
          </div>
          <div>
            <label className="label" htmlFor="to-td">{t("schedule.toDate")}</label>
            <input id="to-td" type="date" name="toDate" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="to-ft">{t("schedule.fromTime")}</label>
            <input id="to-ft" type="time" step={300} name="fromTime" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="to-tt">{t("schedule.toTime")}</label>
            <input id="to-tt" type="time" step={300} name="toTime" className="field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="to-note">{t("schedule.note")}</label>
            <input id="to-note" name="note" maxLength={120} className="field" />
          </div>
          <div>
            <button className="btn-primary">{t("schedule.addTimeOff")}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
