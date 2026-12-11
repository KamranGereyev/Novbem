import { DateTime } from "luxon";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getDb } from "@/db";
import { getMember } from "@/lib/auth";
import { dayContext, weekContext } from "@/lib/dashboard";
import { addDays, isLocalDate, toLocalDate, weekdayOf, type LocalDate } from "@/lib/time";
import { formatDay } from "@/lib/client-dates";

const PX_PER_MIN = 1.1;

type Search = Promise<{ date?: string; view?: string; master?: string }>;

const statusStyle: Record<string, string> = {
  booked: "border-l-brass bg-brass-soft",
  completed: "border-l-teal bg-teal-soft",
  no_show: "border-l-rust bg-rust-soft",
  cancelled: "border-l-line bg-paper text-mute line-through",
};

export default async function CalendarPage({ searchParams }: { searchParams: Search }) {
  const m = (await getMember())!;
  const locale = (await getLocale()) as "az" | "ru";
  const t = await getTranslations();
  const sp = await searchParams;
  const tz = m.salon.timezone;
  const today = toLocalDate(new Date(), tz);
  const date: LocalDate = isLocalDate(sp.date) ? sp.date : today;
  const view = sp.view === "week" ? "week" : "day";
  const db = getDb();

  const monday = addDays(date, 1 - weekdayOf(date));
  const prev = view === "week" ? addDays(date, -7) : addDays(date, -1);
  const next = view === "week" ? addDays(date, 7) : addDays(date, 1);
  const title =
    view === "week"
      ? `${formatDay(monday, locale, { day: "numeric", month: "short" })} – ${formatDay(addDays(monday, 6), locale, { day: "numeric", month: "short" })}`
      : formatDay(date, locale, { weekday: "long", day: "numeric", month: "long" });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="h-display mr-auto text-xl first-letter:uppercase">{title}</h1>
        <div className="flex rounded-lg border border-line bg-card p-0.5" role="group">
          {(["day", "week"] as const).map((v) => (
            <Link
              key={v}
              href={`/dashboard?view=${v}&date=${date}`}
              aria-current={view === v ? "page" : undefined}
              className={`min-h-9 rounded-md px-3 py-1.5 text-sm ${view === v ? "bg-ink text-white" : "text-mute hover:text-ink"}`}
            >
              {t(`calendar.${v}`)}
            </Link>
          ))}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link href={`/dashboard?view=${view}&date=${prev}${sp.master ? `&master=${sp.master}` : ""}`} className="btn-ghost min-h-10 px-3" aria-label={t("calendar.prev")}>
          ‹
        </Link>
        <Link href={`/dashboard?view=${view}&date=${today}${sp.master ? `&master=${sp.master}` : ""}`} className="btn-ghost min-h-10 px-3">
          {t("common.today")}
        </Link>
        <Link href={`/dashboard?view=${view}&date=${next}${sp.master ? `&master=${sp.master}` : ""}`} className="btn-ghost min-h-10 px-3" aria-label={t("calendar.next")}>
          ›
        </Link>
        <Link href={`/dashboard/bookings/new?date=${date}`} className="btn-primary ml-auto min-h-10">
          + {t("calendar.newBooking")}
        </Link>
      </div>

      <div className="mt-4">
        {view === "day" ? (
          <DayView date={date} />
        ) : (
          <WeekView monday={monday} />
        )}
      </div>
    </div>
  );

  async function DayView({ date }: { date: LocalDate }) {
    const ctx = await dayContext(db, m, date);
    if (ctx.masters.length === 0) return <SetupHint />;
    const weekday = weekdayOf(date);
    const local = (d: Date) => {
      const x = DateTime.fromJSDate(d, { zone: tz });
      return x.toISODate() === date ? x.hour * 60 + x.minute : x.toISODate()! < date ? 0 : 1440;
    };
    const dayHours = ctx.hours.filter((h) => h.weekday === weekday);
    // On a phone only one master's column fits: tabs pick it, wider screens show all.
    const shown = ctx.masters.find((x) => x.id === sp.master)?.id ?? ctx.masters[0].id;
    const active = ctx.bookings.filter((b) => b.booking.status !== "cancelled");
    const cancelled = ctx.bookings.filter((b) => b.booking.status === "cancelled");
    let startMin = Math.min(9 * 60, ...dayHours.map((h) => h.startMinute), ...active.map((b) => local(b.booking.startsAt)));
    let endMin = Math.max(21 * 60, ...dayHours.map((h) => h.endMinute), ...active.map((b) => local(b.booking.endsAt)));
    startMin = Math.floor(startMin / 60) * 60;
    endMin = Math.min(1440, Math.ceil(endMin / 60) * 60);
    const height = (endMin - startMin) * PX_PER_MIN;
    const y = (min: number) => (min - startMin) * PX_PER_MIN;
    const hourMarks = Array.from({ length: (endMin - startMin) / 60 + 1 }, (_, i) => startMin + i * 60);

    return (
      <>
        {active.length === 0 && <p className="mb-3 text-mute">{t("calendar.empty")}</p>}
        {ctx.masters.length > 1 && (
          <nav aria-label={t("schedule.masterSelect")} className="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:hidden">
            {ctx.masters.map((x) => {
              const count = active.filter((b) => b.booking.masterId === x.id).length;
              return (
                <Link
                  key={x.id}
                  href={`/dashboard?view=day&date=${date}&master=${x.id}`}
                  aria-current={x.id === shown ? "page" : undefined}
                  className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm ${x.id === shown ? "border-ink bg-ink text-white" : "border-line bg-card"}`}
                >
                  {x.name}
                  <span className={`tabular-nums ${x.id === shown ? "text-white/70" : "text-mute"}`}>{count}</span>
                </Link>
              );
            })}
          </nav>
        )}
        <div className="panel overflow-x-auto">
          <div className="flex sm:min-w-fit">
            <div className="sticky left-0 z-10 w-12 shrink-0 border-r border-line bg-card">
              <div className="h-10 border-b border-line" />
              <div className="relative" style={{ height }}>
                {hourMarks.slice(0, -1).map((h) => (
                  <span key={h} className="absolute right-1.5 -translate-y-1/2 text-xs tabular-nums text-mute" style={{ top: y(h) }}>
                    {String(h / 60).padStart(2, "0")}:00
                  </span>
                ))}
              </div>
            </div>
            {ctx.masters.map((master) => {
              const work = dayHours.filter((h) => h.masterId === master.id).sort((a, b) => a.startMinute - b.startMinute);
              const offs = ctx.timeOff.filter((o) => o.masterId === master.id);
              const mine = active.filter((b) => b.booking.masterId === master.id);
              // Shade the hours the master does not work.
              const gaps: [number, number][] = [];
              let cursor = startMin;
              for (const w of work) {
                if (w.startMinute > cursor) gaps.push([cursor, w.startMinute]);
                cursor = Math.max(cursor, w.endMinute);
              }
              if (cursor < endMin) gaps.push([cursor, endMin]);
              return (
                <div key={master.id} className={`${master.id === shown ? "flex-1" : "hidden sm:block sm:flex-1"} min-w-0 border-r border-line last:border-r-0 sm:min-w-[112px]`}>
                  <div className="flex h-10 items-center justify-center border-b border-line px-2 text-sm font-semibold">
                    <span className="truncate">{master.name}</span>
                  </div>
                  <div className="relative" style={{ height }}>
                    {hourMarks.slice(1, -1).map((h) => (
                      <div key={h} className="absolute inset-x-0 border-t border-line/70" style={{ top: y(h) }} />
                    ))}
                    {gaps.map(([a, b]) => (
                      <div key={a} className="absolute inset-x-0 bg-[repeating-linear-gradient(-45deg,#eef1ef_0_6px,#f7f8f7_6px_12px)]" style={{ top: y(a), height: (b - a) * PX_PER_MIN }} />
                    ))}
                    {offs.map((o) => {
                      const a = Math.max(local(o.startsAt), startMin);
                      const b = Math.min(local(o.endsAt), endMin);
                      if (b <= a) return null;
                      return (
                        <div key={o.id} className="absolute inset-x-0 flex items-start justify-center bg-ink/10 pt-1 text-xs text-mute" style={{ top: y(a), height: (b - a) * PX_PER_MIN }}>
                          {o.note || t("calendar.dayOff")}
                        </div>
                      );
                    })}
                    {work.length === 0 && (
                      <p className="absolute inset-x-0 top-3 text-center text-xs text-mute">{t("calendar.dayOff")}</p>
                    )}
                    {mine.map(({ booking, client, service }) => {
                      const a = local(booking.startsAt);
                      const b = local(booking.endsAt);
                      const h = Math.max((b - a) * PX_PER_MIN - 2, 22);
                      return (
                        <Link
                          key={booking.id}
                          href={`/dashboard/bookings/${booking.id}`}
                          className={`absolute inset-x-1 overflow-hidden rounded-md border-l-4 px-1.5 py-1 text-xs leading-tight shadow-[0_1px_0_rgba(22,35,43,0.08)] hover:ring-2 hover:ring-ink/30 ${statusStyle[booking.status]}`}
                          style={{ top: y(a) + 1, height: h }}
                        >
                          <span className="font-semibold tabular-nums">
                            {DateTime.fromJSDate(booking.startsAt, { zone: tz }).toFormat("HH:mm")}
                          </span>{" "}
                          <span className="font-medium">{client.name}</span>
                          {h > 34 && <span className="block truncate text-mute">{locale === "ru" ? service.nameRu : service.nameAz}</span>}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {cancelled.length > 0 && (
          <div className="mt-4">
            <h2 className="mb-2 text-sm font-medium text-mute">{t("status.cancelled")}</h2>
            <ul className="space-y-1 text-sm">
              {cancelled.map(({ booking, client }) => (
                <li key={booking.id}>
                  <Link href={`/dashboard/bookings/${booking.id}`} className="text-mute underline-offset-4 hover:underline">
                    {DateTime.fromJSDate(booking.startsAt, { zone: tz }).toFormat("HH:mm")} {client.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  }

  async function WeekView({ monday }: { monday: LocalDate }) {
    const ctx = await weekContext(db, m, monday);
    if (ctx.masters.length === 0) return <SetupHint />;
    const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const masterName = new Map(ctx.masters.map((x) => [x.id, x.name]));
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {days.map((d) => {
          const list = ctx.bookings.filter(
            (b) => b.booking.status !== "cancelled" && toLocalDate(b.booking.startsAt, tz) === d,
          );
          return (
            <section key={d} className={`panel p-3 ${d === today ? "ring-2 ring-brass" : ""}`}>
              <Link href={`/dashboard?view=day&date=${d}`} className="flex items-baseline justify-between gap-2 hover:underline">
                <h2 className="font-semibold first-letter:uppercase">{formatDay(d, locale, { weekday: "long", day: "numeric" })}</h2>
                <span className="text-sm text-mute">{t("calendar.bookingsCount", { count: list.length })}</span>
              </Link>
              {list.length > 0 && (
                <ul className="mt-2 space-y-1">
                  {list.map(({ booking, client }) => (
                    <li key={booking.id}>
                      <Link href={`/dashboard/bookings/${booking.id}`} className={`flex gap-2 rounded-md border-l-4 px-2 py-1 text-sm ${statusStyle[booking.status]}`}>
                        <span className="font-semibold tabular-nums">{DateTime.fromJSDate(booking.startsAt, { zone: tz }).toFormat("HH:mm")}</span>
                        <span className="truncate">{client.name}</span>
                        {m.isOwner && ctx.masters.length > 1 && (
                          <span className="ml-auto max-w-[45%] truncate text-mute">{masterName.get(booking.masterId)}</span>
                        )}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  function SetupHint() {
    return (
      <div className="panel p-5">
        <p>{t("calendar.setupHint")}</p>
        {m.isOwner && (
          <Link href="/dashboard/settings" className="btn-primary mt-4">
            {t("calendar.goSettings")}
          </Link>
        )}
      </div>
    );
  }
}
