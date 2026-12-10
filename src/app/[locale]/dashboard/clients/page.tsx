import { getLocale, getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { getDb } from "@/db";
import { getMember } from "@/lib/auth";
import { listClients } from "@/lib/dashboard";
import { formatPhone } from "@/lib/phone";
import { formatInstantDayMonth } from "@/lib/client-dates";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  if (!m.isOwner) return redirect({ href: "/dashboard", locale });
  const t = await getTranslations("clients");
  const rows = await listClients(getDb(), m.salon.id, q.slice(0, 60));
  const tz = m.salon.timezone;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="h-display text-2xl">{t("title")}</h1>
      <form role="search" className="flex gap-2">
        <input name="q" defaultValue={q} placeholder={t("search")} aria-label={t("search")} className="field flex-1" />
        <button className="btn-ghost">{t("searchButton")}</button>
      </form>
      {rows.length === 0 ? (
        <p className="panel p-4 text-mute">{q ? t("notFound") : t("empty")}</p>
      ) : (
        <ul className="panel divide-y divide-line">
          {rows.map((r) => (
            <li key={r.client.id}>
              <Link href={`/dashboard/clients/${r.client.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-paper">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.client.name}</span>
                  <span className="block text-sm text-mute">{formatPhone(r.client.phone)}</span>
                </span>
                <span className="text-right text-sm">
                  <span className="block">
                    {t("visits")}: {r.visits}
                    {r.noShows > 0 && (
                      <span className="ml-2 text-rust">
                        {t("noShows")}: {r.noShows}
                      </span>
                    )}
                  </span>
                  <span className="block text-mute">{r.last ? formatInstantDayMonth(new Date(r.last), tz, locale) : t("never")}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
