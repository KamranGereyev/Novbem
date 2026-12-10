import { and, asc, eq } from "drizzle-orm";
import { getLocale, getTranslations } from "next-intl/server";
import { getDb } from "@/db";
import { services } from "@/db/schema";
import { getMember } from "@/lib/auth";
import { visibleMasters } from "@/lib/dashboard";
import { isLocalDate, toLocalDate } from "@/lib/time";
import { ManualBookingForm } from "@/components/dashboard/ManualBookingForm";
import { FormError } from "@/components/AuthShell";
import { errorKey } from "@/lib/errors";

export default async function NewBookingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const m = (await getMember())!;
  const locale = (await getLocale()) as "az" | "ru";
  const t = await getTranslations();
  const db = getDb();
  const [svc, ms] = await Promise.all([
    db
      .select()
      .from(services)
      .where(and(eq(services.salonId, m.salon.id), eq(services.active, true)))
      .orderBy(asc(services.sortOrder)),
    visibleMasters(db, m),
  ]);
  const date = isLocalDate(sp.date) ? sp.date : toLocalDate(new Date(), m.salon.timezone);

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="h-display text-2xl">{t("newBooking.title")}</h1>
      <p className="mb-5 mt-1 text-mute">{t("newBooking.hint")}</p>
      <FormError message={sp.error ? t(errorKey(sp.error)!) : null} />
      {svc.length === 0 || ms.length === 0 ? (
        <p className="panel p-4">{t("calendar.setupHint")}</p>
      ) : (
        <ManualBookingForm
          slug={m.salon.slug}
          timezone={m.salon.timezone}
          services={svc.map((s) => ({ id: s.id, name: locale === "ru" ? s.nameRu : s.nameAz, durationMinutes: s.durationMinutes }))}
          masters={ms.map((x) => ({ id: x.id, name: x.name }))}
          defaults={{
            date,
            serviceId: sp.serviceId,
            masterId: sp.masterId,
            clientName: sp.clientName,
            clientPhone: sp.clientPhone,
          }}
        />
      )}
    </div>
  );
}
