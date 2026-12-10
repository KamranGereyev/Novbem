import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getDb } from "@/db";
import { findBookingByToken } from "@/lib/booking";
import { getPublicSalon } from "@/lib/public";
import { SalonHeader } from "@/components/booking/SalonHeader";
import { BookingFlow } from "@/components/booking/BookingFlow";
import { CancelButton } from "@/components/booking/CancelButton";
import { Link } from "@/i18n/navigation";
import { formatClock, formatInstantDate, formatInstantDayMonth } from "@/lib/client-dates";
import { formatAzn } from "@/lib/money";
import { FormNotice } from "@/components/AuthShell";

export const dynamic = "force-dynamic";

export const metadata = { robots: { index: false } };

export default async function ManageBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: "az" | "ru"; token: string }>;
  searchParams: Promise<{ new?: string; moved?: string; move?: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const db = getDb();
  const found = await findBookingByToken(db, token);
  if (!found) notFound();
  const t = await getTranslations();
  const { booking, salon, service, master } = found;
  const tz = salon.timezone;
  const date = formatInstantDate(booking.startsAt, tz, locale);
  const time = formatClock(booking.startsAt, tz);
  const upcoming = booking.status === "booked" && booking.startsAt > new Date();
  const serviceName = locale === "ru" ? service.nameRu : service.nameAz;
  const publicData = sp.move && upcoming ? await getPublicSalon(db, salon.slug, locale) : null;

  return (
    <main className="min-h-dvh pb-16">
      <SalonHeader name={salon.name} address={salon.address} phone={salon.phone} />
      <div className="mx-auto max-w-lg space-y-4 px-4 pt-5">
        {sp.new && upcoming && (
          <div className="panel border-teal/40 bg-teal-soft px-4 py-4">
            <h2 className="h-display text-xl text-teal">{t("booking.doneTitle")}</h2>
            <p className="mt-1">{t("booking.doneText", { date: formatInstantDayMonth(booking.startsAt, tz, locale), time })}</p>
            <p className="mt-3 text-sm text-mute">{t("booking.manageHint")}</p>
          </div>
        )}
        <FormNotice message={sp.moved ? t("manage.moved") : null} />

        <section className="panel px-4 py-4">
          <h2 className="text-sm text-mute">{t("manage.title")}</h2>
          <p className="mt-1 text-xl font-semibold">{serviceName}</p>
          <dl className="mt-3 space-y-1 text-[15px]">
            <div className="flex justify-between gap-4">
              <dt className="text-mute">{t("bookingDetail.time")}</dt>
              <dd className="text-right font-medium">{date}, {time}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-mute">{t("bookingDetail.master")}</dt>
              <dd className="font-medium">{master.name}</dd>
            </div>
            {booking.priceMinor != null && (
              <div className="flex justify-between gap-4">
                <dt className="text-mute">{t("bookingDetail.price")}</dt>
                <dd className="font-medium">{formatAzn(booking.priceMinor)}</dd>
              </div>
            )}
          </dl>
          {booking.status === "cancelled" && <p className="mt-4 font-medium text-rust">{t("manage.cancelledText")}</p>}
          {booking.status !== "cancelled" && !upcoming && <p className="mt-4 text-mute">{t("manage.pastText")}</p>}
        </section>

        {upcoming && !publicData && (
          <div className="space-y-2">
            <Link href={`/b/${token}?move=1`} className="btn-ghost w-full">
              {t("manage.reschedule")}
            </Link>
            <CancelButton token={token} />
          </div>
        )}

        {publicData && (
          <BookingFlow
            mode="move"
            token={token}
            salon={publicData.salon}
            services={publicData.services}
            masters={publicData.masters}
            serviceId={booking.serviceId}
            masterId={booking.masterId}
          />
        )}

        {!upcoming && (
          <Link href={`/s/${salon.slug}`} className="btn-primary w-full">
            {t("manage.bookAgain")}
          </Link>
        )}
        {salon.phone && (
          <a href={`tel:${salon.phone}`} className="btn-ghost w-full">
            {t("manage.call")}
          </a>
        )}
      </div>
    </main>
  );
}
