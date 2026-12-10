import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { getDb } from "@/db";
import { clients } from "@/db/schema";
import { getMember } from "@/lib/auth";
import { clientHistory } from "@/lib/dashboard";
import { formatPhone } from "@/lib/phone";
import { formatClock, formatInstantDate } from "@/lib/client-dates";
import { saveClientNotesAction } from "@/actions/dashboard";
import { FormNotice } from "@/components/AuthShell";

const statusTone: Record<string, string> = {
  booked: "bg-teal-soft text-teal",
  completed: "bg-paper text-ink",
  no_show: "bg-rust-soft text-rust",
  cancelled: "bg-paper text-mute line-through",
};

export default async function ClientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  if (!m.isOwner) return redirect({ href: "/dashboard", locale });
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const db = getDb();
  const [client] = await db.select().from(clients).where(and(eq(clients.id, id), eq(clients.salonId, m.salon.id)));
  if (!client) notFound();
  const history = await clientHistory(db, m.salon.id, id);
  const t = await getTranslations();
  const tz = m.salon.timezone;
  const visits = history.filter((h) => h.booking.status === "completed").length;
  const noShows = history.filter((h) => h.booking.status === "no_show").length;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/dashboard/clients" className="text-sm text-mute hover:text-ink">
        ← {t("clients.back")}
      </Link>
      <div className="panel p-4">
        <h1 className="h-display text-2xl">{client.name}</h1>
        <p className="mt-1">
          <a href={`tel:${client.phone}`} className="underline decoration-line underline-offset-4">
            {formatPhone(client.phone)}
          </a>
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-3 text-center">
          <div className="rounded-lg bg-paper p-2">
            <dt className="text-xs text-mute">{t("clients.total")}</dt>
            <dd className="text-xl font-semibold">{history.length}</dd>
          </div>
          <div className="rounded-lg bg-paper p-2">
            <dt className="text-xs text-mute">{t("clients.visits")}</dt>
            <dd className="text-xl font-semibold">{visits}</dd>
          </div>
          <div className="rounded-lg bg-paper p-2">
            <dt className="text-xs text-mute">{t("clients.noShows")}</dt>
            <dd className={`text-xl font-semibold ${noShows ? "text-rust" : ""}`}>{noShows}</dd>
          </div>
        </dl>
      </div>

      <form action={saveClientNotesAction} className="panel space-y-2 p-4">
        <input type="hidden" name="id" value={client.id} />
        <label htmlFor="notes" className="label">
          {t("clients.notes")}
        </label>
        <textarea id="notes" name="notes" defaultValue={client.notes ?? ""} rows={3} maxLength={2000} className="field" />
        <FormNotice message={sp.saved ? t("common.saved") : null} />
        <button className="btn-ghost">{t("common.save")}</button>
      </form>

      <section className="panel p-4">
        <h2 className="mb-3 text-lg font-semibold">{t("clients.history")}</h2>
        <ul className="divide-y divide-line">
          {history.map((h) => (
            <li key={h.booking.id}>
              <Link href={`/dashboard/bookings/${h.booking.id}`} className="flex items-center gap-3 py-2.5 hover:bg-paper">
                <span className="flex-1 text-sm">
                  <span className="block font-medium">
                    {formatInstantDate(h.booking.startsAt, tz, locale)}, {formatClock(h.booking.startsAt, tz)}
                  </span>
                  <span className="block text-mute">
                    {locale === "ru" ? h.service.nameRu : h.service.nameAz}, {h.master.name}
                  </span>
                </span>
                <span className={`rounded-full px-2.5 py-1 text-xs ${statusTone[h.booking.status]}`}>
                  {t(`status.${h.booking.status}`)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
