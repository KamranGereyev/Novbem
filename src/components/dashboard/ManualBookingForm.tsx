"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createManualBookingAction } from "@/actions/dashboard";
import { formatClock } from "@/lib/client-dates";
import { ENABLED_LOCALES } from "@/config/brand";

type Opt = { id: string; name: string; serviceIds?: string[] };

export function ManualBookingForm({
  slug,
  timezone,
  services,
  masters,
  defaults,
}: {
  slug: string;
  timezone: string;
  services: { id: string; name: string; durationMinutes: number }[];
  masters: Opt[];
  defaults: { date: string; serviceId?: string; masterId?: string; clientName?: string; clientPhone?: string };
}) {
  const t = useTranslations();
  const [serviceId, setServiceId] = useState(defaults.serviceId || services[0]?.id || "");
  const [masterId, setMasterId] = useState(defaults.masterId || masters[0]?.id || "");
  const [date, setDate] = useState(defaults.date);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [time, setTime] = useState("");

  useEffect(() => {
    if (!serviceId || !masterId || !date) return;
    const ctrl = new AbortController();
    setSlots(null);
    setTime("");
    fetch(`/api/public/${slug}/slots?${new URLSearchParams({ service: serviceId, master: masterId, date })}`, {
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? r.json() : { slots: [] }))
      .then((d: { slots: { start: string }[] }) => setSlots(d.slots.map((s) => formatClock(s.start, timezone))))
      .catch(() => {});
    return () => ctrl.abort();
  }, [serviceId, masterId, date, slug, timezone]);

  return (
    <form action={createManualBookingAction} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="nb-service">{t("newBooking.service")}</label>
          <select id="nb-service" name="serviceId" className="field" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {t("common.minutes", { count: s.durationMinutes })}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="nb-master">{t("newBooking.master")}</label>
          <select id="nb-master" name="masterId" className="field" value={masterId} onChange={(e) => setMasterId(e.target.value)} disabled={masters.length === 1}>
            {masters.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
          {masters.length === 1 && <input type="hidden" name="masterId" value={masterId} />}
        </div>
        <div>
          <label className="label" htmlFor="nb-date">{t("newBooking.date")}</label>
          <input id="nb-date" name="date" type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
      </div>

      <fieldset>
        <legend className="label">{t("newBooking.freeTimes")}</legend>
        {slots === null ? (
          <p className="text-mute">{t("common.loading")}</p>
        ) : slots.length === 0 ? (
          <p className="text-mute">{t("booking.noSlots")}</p>
        ) : (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {slots.map((s) => (
              <label key={s} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border text-[15px] font-medium tabular-nums ${time === s ? "border-brass bg-brass" : "border-line bg-card hover:border-ink"}`}>
                <input type="radio" name="time" value={s} checked={time === s} onChange={() => setTime(s)} className="sr-only" />
                {s}
              </label>
            ))}
          </div>
        )}
        <div className="mt-3 max-w-48">
          <label className="label" htmlFor="nb-custom">{t("newBooking.otherTime")}</label>
          <input id="nb-custom" name="customTime" type="time" step={300} className="field" onChange={() => setTime("")} />
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="nb-name">{t("newBooking.clientName")}</label>
          <input id="nb-name" name="clientName" className="field" defaultValue={defaults.clientName} required maxLength={80} />
        </div>
        <div>
          <label className="label" htmlFor="nb-phone">{t("newBooking.clientPhone")}</label>
          <input id="nb-phone" name="clientPhone" type="tel" inputMode="tel" className="field" defaultValue={defaults.clientPhone} placeholder="050 123 45 67" required />
        </div>
        {ENABLED_LOCALES.length > 1 ? (
          <div>
            <label className="label" htmlFor="nb-lang">{t("common.language")}</label>
            <select id="nb-lang" name="clientLocale" className="field" defaultValue="az">
              <option value="az">Azərbaycanca</option>
              <option value="ru">Русский</option>
            </select>
          </div>
        ) : (
          <input type="hidden" name="clientLocale" value={ENABLED_LOCALES[0]} />
        )}
        <div>
          <label className="label" htmlFor="nb-note">{t("newBooking.note")}</label>
          <input id="nb-note" name="note" className="field" maxLength={500} />
        </div>
      </div>
      <button className="btn-primary w-full sm:w-auto">{t("newBooking.create")}</button>
    </form>
  );
}
