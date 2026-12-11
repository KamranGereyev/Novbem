import { notFound } from "next/navigation";
import { DateTime } from "luxon";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getDb } from "@/db";
import { getMember } from "@/lib/auth";
import { bookingForMember, clientStats, visibleMasters } from "@/lib/dashboard";
import { formatPhone } from "@/lib/phone";
import { formatAzn } from "@/lib/money";
import { whatsappLink } from "@/lib/whatsapp-link";
import { manageBookingUrl } from "@/lib/urls";
import { formatDateForMessage, formatTimeForMessage, renderMessage } from "@/lib/notifications/templates";
import { cancelBookingAction, moveBookingAction, setStatusAction } from "@/actions/dashboard";
import { FormError, FormNotice } from "@/components/AuthShell";
import { ConfirmSubmit } from "@/components/dashboard/ConfirmSubmit";
import { errorKey } from "@/lib/errors";

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; moved?: string; created?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const m = (await getMember())!;
  const locale = (await getLocale()) as "az" | "ru";
  const t = await getTranslations();
  const db = getDb();
  const row = await bookingForMember(db, m, id);
  if (!row) notFound();
  const { booking, client, service, master } = row;
  const tz = m.salon.timezone;
  const start = DateTime.fromJSDate(booking.startsAt, { zone: tz });
  const end = DateTime.fromJSDate(booking.endsAt, { zone: tz });
  const stats = await clientStats(db, m.salon.id, client.id);
  const mastersList = m.isOwner ? await visibleMasters(db, m) : [master];
  const serviceName = locale === "ru" ? service.nameRu : service.nameAz;

  // Ready-made confirmation the salon can send from its own WhatsApp.
  const waText = renderMessage("client_confirmation", booking.locale, {
    salonName: m.salon.name,
    clientName: client.name,
    clientPhone: client.phone,
    serviceName: booking.locale === "ru" ? service.nameRu : service.nameAz,
    masterName: master.name,
    date: formatDateForMessage(booking.startsAt, tz, booking.locale),
    time: formatTimeForMessage(booking.startsAt, tz),
    manageUrl: manageBookingUrl(booking.manageToken, booking.locale),
  });

  const statusTone: Record<string, string> = {
    booked: "bg-brass-soft text-brass-deep",
    completed: "bg-teal-soft text-teal",
    no_show: "bg-rust-soft text-rust",
    cancelled: "bg-paper text-mute",
  };

  return (
    <div className="mx-auto max-w-xl">
      <Link href={`/dashboard?date=${start.toISODate()}`} className="text-sm text-mute hover:text-ink">
        ‹ {t("nav.calendar")}
      </Link>
      <div className="mt-2 flex items-start justify-between gap-3">
        <h1 className="h-display min-w-0 break-words text-2xl">{client.name}</h1>
        <span className={`mt-1 rounded-full px-2.5 py-1 text-sm font-medium ${statusTone[booking.status]}`}>
          {t(`status.${booking.status}`)}
        </span>
      </div>
      <p className="mt-1 text-mute">
        <a href={`tel:${client.phone}`} className="underline-offset-4 hover:underline">
          {formatPhone(client.phone)}
        </a>
        {" · "}
        {t("bookingDetail.visits", { count: stats.visits })}
        {stats.noShows > 0 && <span className="text-rust"> · {t("bookingDetail.noShows", { count: stats.noShows })}</span>}
      </p>

      <div className="mt-4">
        <FormError message={sp.error ? t(errorKey(sp.error)!) : null} />
        <FormNotice message={sp.moved ? t("manage.moved") : sp.created ? t("common.saved") : null} />
      </div>

      <dl className="panel divide-y divide-line">
        {[
          [t("bookingDetail.time"), `${start.setLocale(locale).toFormat("cccc, d MMMM")}, ${start.toFormat("HH:mm")}–${end.toFormat("HH:mm")}`],
          [t("bookingDetail.service"), serviceName],
          [t("bookingDetail.master"), master.name],
          [t("bookingDetail.price"), formatAzn(booking.priceMinor) ?? "—"],
          [t("bookingDetail.source"), t(`source.${booking.source}`)],
          ...(booking.note ? [[t("bookingDetail.note"), booking.note]] : []),
        ].map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 px-4 py-2.5">
            <dt className="text-mute">{k}</dt>
            <dd className="text-right font-medium first-letter:uppercase">{v}</dd>
          </div>
        ))}
      </dl>

      {booking.status !== "cancelled" && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {booking.status !== "completed" && (
            <form action={setStatusAction}>
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="status" value="completed" />
              <button className="btn w-full bg-teal text-white hover:bg-teal/90">{t("bookingDetail.markCompleted")}</button>
            </form>
          )}
          {booking.status !== "no_show" && (
            <form action={setStatusAction}>
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="status" value="no_show" />
              <button className="btn w-full border border-rust/50 bg-card text-rust hover:bg-rust-soft">{t("bookingDetail.markNoShow")}</button>
            </form>
          )}
          {booking.status !== "booked" && (
            <form action={setStatusAction}>
              <input type="hidden" name="bookingId" value={booking.id} />
              <input type="hidden" name="status" value="booked" />
              <button className="btn-ghost w-full">{t("bookingDetail.markBooked")}</button>
            </form>
          )}
        </div>
      )}

      <div className="mt-2 grid grid-cols-2 gap-2">
        <a href={whatsappLink(client.phone, waText)} target="_blank" rel="noopener noreferrer" className="btn-ghost col-span-2">
          {t("bookingDetail.sendWhatsApp")}
        </a>
        <a href={`tel:${client.phone}`} className="btn-ghost">
          {t("bookingDetail.callClient")}
        </a>
        {booking.status === "booked" && (
          <form action={cancelBookingAction}>
            <input type="hidden" name="bookingId" value={booking.id} />
            <ConfirmSubmit message={t("bookingDetail.cancelConfirm")} className="btn-danger w-full">
              {t("bookingDetail.cancelBooking")}
            </ConfirmSubmit>
          </form>
        )}
      </div>

      {booking.status === "booked" && (
        <details className="panel mt-4 px-4 py-3">
          <summary className="cursor-pointer font-semibold">{t("bookingDetail.moveTitle")}</summary>
          <form action={moveBookingAction} className="mt-3 grid grid-cols-2 gap-3">
            <input type="hidden" name="bookingId" value={booking.id} />
            <div>
              <label className="label" htmlFor="mv-date">{t("bookingDetail.date")}</label>
              <input id="mv-date" name="date" type="date" defaultValue={start.toISODate()!} required className="field" />
            </div>
            <div>
              <label className="label" htmlFor="mv-time">{t("bookingDetail.startTime")}</label>
              <input id="mv-time" name="time" type="time" step={300} defaultValue={start.toFormat("HH:mm")} required className="field" />
            </div>
            {m.isOwner && (
              <div className="col-span-2">
                <label className="label" htmlFor="mv-master">{t("bookingDetail.master")}</label>
                <select id="mv-master" name="masterId" defaultValue={master.id} className="field">
                  {mastersList.map((x) => (
                    <option key={x.id} value={x.id}>{x.name}</option>
                  ))}
                </select>
              </div>
            )}
            <button className="btn-primary col-span-2">{t("bookingDetail.move")}</button>
          </form>
        </details>
      )}

      <p className="mt-6 break-all text-xs text-mute">
        {t("bookingDetail.manageLink")}: {manageBookingUrl(booking.manageToken, booking.locale)}
      </p>
    </div>
  );
}
