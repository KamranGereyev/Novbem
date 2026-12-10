"use client";
import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { PublicMaster, PublicSalon, PublicService } from "@/lib/public";
import { formatAzn } from "@/lib/money";
import { addDaysStr, formatClock, formatDay, formatInstantDate, hourInZone, todayInZone } from "@/lib/client-dates";

type Slot = { start: string; masterIds: string[] };

type Props =
  | {
      mode: "book";
      salon: PublicSalon;
      services: PublicService[];
      masters: PublicMaster[];
    }
  | {
      mode: "move";
      salon: PublicSalon;
      services: PublicService[];
      masters: PublicMaster[];
      token: string;
      serviceId: string;
      masterId: string;
    };

const MAX_DAYS = 30;

export function BookingFlow(props: Props) {
  const t = useTranslations();
  const locale = useLocale() as "az" | "ru";
  const router = useRouter();
  const { salon, services, masters } = props;
  const tz = salon.timezone;

  const [serviceId, setServiceId] = useState<string | null>(props.mode === "move" ? props.serviceId : null);
  const [masterId, setMasterId] = useState<string | null>(props.mode === "move" ? props.masterId : null); // "any" | id
  const days = useMemo(() => {
    const today = todayInZone(tz);
    return Array.from({ length: Math.min(salon.bookingHorizonDays, MAX_DAYS) + 1 }, (_, i) => addDaysStr(today, i));
  }, [tz, salon.bookingHorizonDays]);
  const [date, setDate] = useState<string>(days[0]);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slotStart, setSlotStart] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  const service = services.find((s) => s.id === serviceId) ?? null;
  const mastersForService = service ? masters.filter((m) => m.serviceIds.includes(service.id)) : [];
  const master = masters.find((m) => m.id === masterId) ?? null;

  useEffect(() => {
    if (!serviceId || !masterId) return;
    const ctrl = new AbortController();
    setSlots(null);
    setSlotStart(null);
    const q = new URLSearchParams({ service: serviceId, master: masterId, date });
    if (props.mode === "move") q.set("token", props.token);
    fetch(`/api/public/${salon.slug}/slots?${q}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : { slots: [] }))
      .then((d: { slots: Slot[] }) => setSlots(d.slots))
      .catch(() => {});
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serviceId, masterId, date, salon.slug, reload]);

  const groups = useMemo(() => {
    const g: Record<"morning" | "afternoon" | "evening", Slot[]> = { morning: [], afternoon: [], evening: [] };
    for (const s of slots ?? []) {
      const h = hourInZone(s.start, tz);
      g[h < 12 ? "morning" : h < 17 ? "afternoon" : "evening"].push(s);
    }
    return g;
  }, [slots, tz]);

  function errorText(code: string) {
    return t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.generic");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !slotStart) return;
    setBusy(true);
    setError(null);
    try {
      if (props.mode === "move") {
        const r = await fetch(`/api/manage/${props.token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "move", start: slotStart }),
        });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "generic");
        router.replace(`/b/${props.token}?moved=1`);
        router.refresh();
        return;
      }
      const r = await fetch(`/api/public/${salon.slug}/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId,
          masterId: masterId === "any" ? null : masterId,
          start: slotStart,
          name,
          phone,
          note: note || null,
          locale,
          website,
        }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error ?? "generic");
      router.push(`/b/${d.token}?new=1`);
    } catch (err) {
      const code = err instanceof Error ? err.message : "generic";
      setError(errorText(code));
      if (code === "SLOT_TAKEN") setReload((n) => n + 1);
      setBusy(false);
    }
  }

  const step = !service ? 1 : !masterId ? 2 : !slotStart ? 3 : 4;
  const showSteps = props.mode === "book";

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      {showSteps && (
        <Step n={1} title={t("booking.stepService")} open={step === 1} done={!!service}
          summary={service ? `${service.name} · ${t("common.minutes", { count: service.durationMinutes })}` : undefined}
          onEdit={() => { setServiceId(null); setMasterId(null); setSlotStart(null); }}
          editLabel={t("booking.change")}>
          <ul className="divide-y divide-line">
            {services.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => { setServiceId(s.id); setMasterId(null); }}
                  className="flex w-full items-center justify-between gap-4 py-3 text-left hover:bg-paper/60">
                  <span>
                    <span className="block font-medium">{s.name}</span>
                    <span className="text-sm text-mute">{t("common.minutes", { count: s.durationMinutes })}</span>
                  </span>
                  <span className="shrink-0 font-medium tabular-nums">{formatAzn(s.priceMinor) ?? <span className="text-sm font-normal text-mute">{t("common.priceNotSet")}</span>}</span>
                </button>
              </li>
            ))}
          </ul>
        </Step>
      )}

      {showSteps && (
        <Step n={2} title={t("booking.stepMaster")} open={step === 2} done={!!masterId} locked={!service}
          summary={masterId === "any" ? t("booking.anyMaster") : master?.name}
          onEdit={() => { setMasterId(null); setSlotStart(null); }} editLabel={t("booking.change")}>
          {mastersForService.length === 0 ? (
            <p className="py-2 text-mute">{t("booking.noMasters")}</p>
          ) : (
            <ul className="divide-y divide-line">
              {mastersForService.length > 1 && (
                <li>
                  <button type="button" onClick={() => setMasterId("any")} className="w-full py-3 text-left hover:bg-paper/60">
                    <span className="block font-medium">{t("booking.anyMaster")}</span>
                    <span className="text-sm text-mute">{t("booking.anyMasterHint")}</span>
                  </button>
                </li>
              )}
              {mastersForService.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={() => setMasterId(m.id)} className="flex w-full items-center gap-3 py-3 text-left hover:bg-paper/60">
                    <span aria-hidden className="grid size-9 place-items-center rounded-full bg-brass-soft font-semibold text-brass-deep">
                      {m.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="font-medium">{m.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Step>
      )}

      <Step n={showSteps ? 3 : undefined} title={props.mode === "move" ? t("manage.newTime") : t("booking.stepTime")}
        open={props.mode === "move" || step === 3} done={showSteps && !!slotStart} locked={!masterId}
        summary={slotStart ? `${formatInstantDate(slotStart, tz, locale)}, ${formatClock(slotStart, tz)}` : undefined}
        onEdit={() => setSlotStart(null)} editLabel={t("booking.change")}>
        <div className="-mx-4 overflow-x-auto px-4 pb-1" role="listbox" aria-label={t("booking.pickDay")}>
          <div className="flex gap-2">
            {days.map((d, i) => {
              const selected = d === date;
              return (
                <button key={d} type="button" role="option" aria-selected={selected} onClick={() => setDate(d)}
                  className={`flex min-w-[58px] flex-col items-center rounded-lg border px-2 py-2 ${selected ? "border-ink bg-ink text-white" : "border-line bg-card hover:border-ink"}`}>
                  <span className={`text-xs ${selected ? "text-white/80" : "text-mute"}`}>
                    {i === 0 ? t("common.today") : i === 1 ? t("common.tomorrow") : formatDay(d, locale, { weekday: "short" })}
                  </span>
                  <span className="text-lg font-semibold tabular-nums">{formatDay(d, locale, { day: "numeric" })}</span>
                  <span className={`text-[11px] ${selected ? "text-white/70" : "text-mute"}`}>{formatDay(d, locale, { month: "short" })}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-4 min-h-24">
          {slots === null ? (
            <p className="text-mute">{t("common.loading")}</p>
          ) : slots.length === 0 ? (
            <p className="text-mute">{t("booking.noSlots")}</p>
          ) : (
            (["morning", "afternoon", "evening"] as const).map((k) =>
              groups[k].length ? (
                <div key={k} className="mb-4">
                  <p className="mb-2 text-sm text-mute">{t(`booking.${k}`)}</p>
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
                    {groups[k].map((s) => {
                      const sel = s.start === slotStart;
                      return (
                        <button key={s.start} type="button" aria-pressed={sel} onClick={() => setSlotStart(s.start)}
                          className={`min-h-11 rounded-lg border text-[15px] font-medium tabular-nums ${sel ? "border-brass bg-brass text-ink" : "border-line bg-card hover:border-ink"}`}>
                          {formatClock(s.start, tz)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null,
            )
          )}
        </div>
        {props.mode === "move" && (
          <>
            {error && <p role="alert" className="mb-3 rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p>}
            <button className="btn-primary w-full" disabled={!slotStart || busy}>{t("manage.confirmMove")}</button>
          </>
        )}
      </Step>

      {showSteps && (
        <Step n={4} title={t("booking.stepContact")} open={step === 4} locked={!slotStart}>
          {service && slotStart && (
            <p className="mb-4 rounded-lg bg-brass-soft px-3 py-2 text-[15px] text-ink">
              {t("booking.summary", { service: service.name, date: formatInstantDate(slotStart, tz, locale), time: formatClock(slotStart, tz) })}
              {master && <><br />{t("booking.withMaster", { master: master.name })}</>}
            </p>
          )}
          <div className="space-y-3">
            <div>
              <label htmlFor="b-name" className="label">{t("booking.name")}</label>
              <input id="b-name" className="field" value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="given-name" />
            </div>
            <div>
              <label htmlFor="b-phone" className="label">{t("booking.phone")}</label>
              <input id="b-phone" className="field" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required placeholder={t("booking.phonePlaceholder")} autoComplete="tel" />
            </div>
            <div>
              <label htmlFor="b-note" className="label">{t("booking.note")}</label>
              <textarea id="b-note" className="field min-h-20 py-2" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
            </div>
            <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>Website<input tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
            </div>
            {error && <p role="alert" className="rounded-lg bg-rust-soft px-3 py-2 text-sm text-rust">{error}</p>}
            <button className="btn-primary w-full" disabled={busy || !name.trim() || phone.trim().length < 5}>{t("booking.confirm")}</button>
          </div>
        </Step>
      )}
    </form>
  );
}

function Step({
  n, title, open, done, locked, summary, onEdit, editLabel, children,
}: {
  n?: number; title: string; open: boolean; done?: boolean; locked?: boolean; summary?: string;
  onEdit?: () => void; editLabel?: string; children: React.ReactNode;
}) {
  return (
    <section className={`panel px-4 py-3 ${locked && !open ? "opacity-50" : ""}`} aria-current={open ? "step" : undefined}>
      <div className="flex items-center gap-3">
        {n !== undefined && (
          <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold ${done && !open ? "bg-teal text-white" : open ? "bg-ink text-white" : "bg-paper text-mute"}`}>
            {done && !open ? "✓" : n}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">{title}</h2>
          {!open && done && summary && <p className="truncate text-sm text-mute">{summary}</p>}
        </div>
        {!open && done && onEdit && (
          <button type="button" onClick={onEdit} className="min-h-9 rounded-md px-2 text-sm font-medium text-ink underline underline-offset-4">
            {editLabel}
          </button>
        )}
      </div>
      {open && <div className="mt-3">{children}</div>}
    </section>
  );
}
