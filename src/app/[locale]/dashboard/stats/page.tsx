import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getDb } from "@/db";
import { getMember } from "@/lib/auth";
import { visibleMasters, weekStats } from "@/lib/dashboard";
import { addDays, dayBoundsUtc, isLocalDate, toLocalDate, weekdayOf } from "@/lib/time";
import { formatDay } from "@/lib/client-dates";

type Row = Awaited<ReturnType<typeof weekStats>>[number];
const KEYS = ["total", "online", "manual", "completed", "noShow", "cancelled"] as const;

export default async function StatsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const sp = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  const t = await getTranslations("stats");
  const tz = m.salon.timezone;
  const base = isLocalDate(sp.week) ? sp.week : toLocalDate(new Date(), tz);
  const monday = addDays(base, 1 - weekdayOf(base));
  const sunday = addDays(monday, 6);
  const db = getDb();
  const [ms, rows] = await Promise.all([
    visibleMasters(db, m, true),
    weekStats(db, m.salon.id, dayBoundsUtc(monday, tz).start, dayBoundsUtc(sunday, tz).end, m.isOwner ? null : m.masterId),
  ]);
  const sum = KEYS.reduce(
    (acc, k) => ({ ...acc, [k]: rows.reduce((s, r) => s + r[k], 0) }),
    {} as Record<(typeof KEYS)[number], number>,
  );
  const fmt = (d: string) => formatDay(d, locale, { day: "numeric", month: "long" });
  const name = (id: string) => ms.find((x) => x.id === id)?.name ?? "—";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="h-display text-2xl">{t("title")}</h1>
      <div className="flex items-center gap-2">
        <Link href={`/dashboard/stats?week=${addDays(monday, -7)}`} className="btn-ghost min-h-10 px-3" aria-label={t("prevWeek")}>
          ‹
        </Link>
        <span className="flex-1 text-center font-medium">{t("weekOf", { from: fmt(monday), to: fmt(sunday) })}</span>
        <Link href={`/dashboard/stats?week=${addDays(monday, 7)}`} className="btn-ghost min-h-10 px-3" aria-label={t("nextWeek")}>
          ›
        </Link>
      </div>

      {sum.total + sum.cancelled === 0 ? (
        <p className="panel p-4 text-mute">{t("empty")}</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {KEYS.map((k) => (
              <div key={k} className={`panel p-3 ${k === "total" ? "bg-ink text-white" : ""}`}>
                <dt className={`text-sm ${k === "total" ? "text-white/70" : "text-mute"}`}>{t(k)}</dt>
                <dd className={`h-display text-3xl ${k === "noShow" && sum[k] > 0 ? "text-rust" : ""}`}>{sum[k]}</dd>
              </div>
            ))}
          </dl>
          {m.isOwner && rows.length > 0 && (
            <section className="panel p-4">
              <h2 className="mb-3 text-lg font-semibold">{t("byMaster")}</h2>
              <ul className="divide-y divide-line sm:hidden">
                {rows
                  .slice()
                  .sort((x: Row, y: Row) => y.total - x.total)
                  .map((r) => (
                    <li key={r.masterId} className="py-2.5">
                      <p className="font-medium">{name(r.masterId)}</p>
                      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        {KEYS.map((k) => (
                          <div key={k} className="flex justify-between gap-1">
                            <dt className="truncate text-mute">{t(k)}</dt>
                            <dd className="tabular-nums">{r[k]}</dd>
                          </div>
                        ))}
                      </dl>
                    </li>
                  ))}
              </ul>
              <table className="hidden w-full text-sm sm:table">
                <thead>
                  <tr className="text-left text-mute">
                    <th className="py-1.5 font-normal" />
                    {KEYS.map((k) => (
                      <th key={k} className="px-2 py-1.5 text-right font-normal">
                        {t(k)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows
                    .slice()
                    .sort((a: Row, b: Row) => b.total - a.total)
                    .map((r) => (
                      <tr key={r.masterId}>
                        <th scope="row" className="py-2 text-left font-medium">
                          {name(r.masterId)}
                        </th>
                        {KEYS.map((k) => (
                          <td key={k} className="px-2 py-2 text-right tabular-nums">
                            {r[k]}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      )}
    </div>
  );
}
