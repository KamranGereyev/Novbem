import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getDb } from "@/db";
import { getMember } from "@/lib/auth";
import { settingsData } from "@/lib/dashboard";
import { formatPhone } from "@/lib/phone";
import {
  createMasterLoginAction,
  saveMasterAction,
  saveServiceAction,
  updateSalonAction,
} from "@/actions/dashboard";
import { FormError, FormNotice } from "@/components/AuthShell";
import { ENABLED_LOCALES } from "@/config/brand";

const SHOW_RU = (ENABLED_LOCALES as readonly string[]).includes("ru");

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  const sp = await searchParams;
  const locale = (await getLocale()) as "az" | "ru";
  const m = (await getMember())!;
  if (!m.isOwner) return redirect({ href: "/dashboard", locale });
  const t = await getTranslations();
  const data = await settingsData(getDb(), m.salon.id);
  const s = m.salon;
  const errors: Record<string, string> = {
    invalid: t("settings.invalid"),
    slugTaken: t("settings.slugTaken"),
    emailTaken: t("auth.emailTaken"),
  };
  const anySample = data.masters.some((x) => x.name.includes("nümunə")) || s.name.includes("Nümunə");

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <h1 className="h-display text-2xl">{t("settings.title")}</h1>
      <FormError message={sp.error ? (errors[sp.error] ?? t("errors.generic")) : null} />
      <FormNotice message={sp.saved ? t("common.saved") : null} />
      {anySample && <p className="rounded-lg bg-brass-soft px-3 py-2 text-sm text-brass-deep">{t("settings.sampleWarning")}</p>}

      {/* Salon */}
      <section id="salon" className="panel p-4">
        <h2 className="mb-4 text-lg font-semibold">{t("settings.salon")}</h2>
        <form action={updateSalonAction} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="s-name">{t("settings.salonName")}</label>
            <input id="s-name" name="name" defaultValue={s.name} required maxLength={80} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="s-slug">{t("settings.slug")}</label>
            <input id="s-slug" name="slug" defaultValue={s.slug} required pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" className="field" />
            <p className="mt-1 text-xs text-mute">{t("settings.slugHint")}</p>
          </div>
          <div>
            <label className="label" htmlFor="s-phone">{t("settings.phone")}</label>
            <input id="s-phone" name="phone" type="tel" defaultValue={s.phone ? formatPhone(s.phone) : ""} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="s-address">{t("settings.address")}</label>
            <input id="s-address" name="address" defaultValue={s.address ?? ""} maxLength={200} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="s-step">{t("settings.step")}</label>
            <select id="s-step" name="slotStepMinutes" defaultValue={String(s.slotStepMinutes)} className="field">
              {[5, 10, 15, 20, 30, 60].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="s-notice">{t("settings.notice")}</label>
            <input id="s-notice" name="minNoticeMinutes" type="number" min={0} max={2880} defaultValue={s.minNoticeMinutes} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="s-horizon">{t("settings.horizon")}</label>
            <input id="s-horizon" name="bookingHorizonDays" type="number" min={1} max={120} defaultValue={s.bookingHorizonDays} className="field" />
          </div>
          <div className="flex items-end">
            <button className="btn-primary w-full">{t("common.save")}</button>
          </div>
        </form>
      </section>

      {/* Services */}
      <section id="services" className="panel p-4">
        <h2 className="mb-4 text-lg font-semibold">{t("settings.services")}</h2>
        <div className="space-y-3">
          {data.services.map((svc) => (
            <ServiceForm key={svc.id} svc={svc} />
          ))}
          <details className="rounded-lg border border-dashed border-line p-3">
            <summary className="cursor-pointer font-medium">+ {t("settings.addService")}</summary>
            <div className="mt-3">
              <ServiceForm />
            </div>
          </details>
        </div>
      </section>

      {/* Masters */}
      <section id="masters" className="panel p-4">
        <h2 className="mb-4 text-lg font-semibold">{t("settings.masters")}</h2>
        <div className="space-y-4">
          {data.masters.map((ms) => {
            const login = data.logins.find((l) => l.masterId === ms.id);
            const linked = data.links.filter((l) => l.masterId === ms.id).map((l) => l.serviceId);
            return (
              <div key={ms.id} className="rounded-lg border border-line p-3">
                <MasterForm master={ms} linked={linked} />
                <div className="mt-3 border-t border-line pt-3">
                  <p className="text-sm font-medium">{t("settings.login")}</p>
                  {login ? (
                    <p className="text-sm text-mute">{t("settings.hasLogin", { email: login.email })}</p>
                  ) : (
                    <>
                      <p className="mb-2 text-sm text-mute">{t("settings.loginHint")}</p>
                      <form action={createMasterLoginAction} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <input type="hidden" name="masterId" value={ms.id} />
                        <input name="email" type="email" required placeholder={t("settings.loginEmail")} aria-label={t("settings.loginEmail")} className="field" />
                        <input name="password" type="text" minLength={8} required placeholder={t("settings.loginPassword")} aria-label={t("settings.loginPassword")} className="field" autoComplete="off" />
                        <button className="btn-ghost">{t("settings.createLogin")}</button>
                      </form>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          <details className="rounded-lg border border-dashed border-line p-3">
            <summary className="cursor-pointer font-medium">+ {t("settings.addMaster")}</summary>
            <div className="mt-3">
              <MasterForm linked={[]} />
            </div>
          </details>
        </div>
      </section>
    </div>
  );

  function ServiceForm({ svc }: { svc?: (typeof data.services)[number] }) {
    const price = svc?.priceMinor != null ? String(svc.priceMinor / 100) : "";
    return (
      <form action={saveServiceAction} className={`grid grid-cols-2 gap-2 sm:items-end ${SHOW_RU ? "sm:grid-cols-[2fr_2fr_1fr_1fr_auto_auto]" : "sm:grid-cols-[3fr_1fr_1fr_auto_auto]"}`}>
        {svc && <input type="hidden" name="id" value={svc.id} />}
        <div className="col-span-2 sm:col-span-1">
          <label className="label text-xs">{t("settings.serviceNameAz")}</label>
          <input name="nameAz" defaultValue={svc?.nameAz} required maxLength={80} className="field" />
        </div>
        {SHOW_RU ? (
          <div className="col-span-2 sm:col-span-1">
            <label className="label text-xs">{t("settings.serviceNameRu")}</label>
            <input name="nameRu" defaultValue={svc?.nameRu} maxLength={80} className="field" />
          </div>
        ) : (
          svc && <input type="hidden" name="nameRu" value={svc.nameRu} />
        )}
        <div>
          <label className="label text-xs">{t("settings.duration")}</label>
          <input name="durationMinutes" type="number" min={5} max={600} step={5} defaultValue={svc?.durationMinutes ?? 30} required className="field" />
        </div>
        <div>
          <label className="label text-xs">{t("settings.price")}</label>
          <input name="price" inputMode="decimal" defaultValue={price} placeholder="—" className="field" />
        </div>
        {svc ? (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="active" defaultChecked={svc.active} className="size-5 accent-ink" />
            {t("settings.active")}
          </label>
        ) : (
          <span />
        )}
        <button className="btn-ghost">{svc ? t("common.save") : t("common.add")}</button>
      </form>
    );
  }

  function MasterForm({ master, linked }: { master?: (typeof data.masters)[number]; linked: string[] }) {
    return (
      <form action={saveMasterAction} className="space-y-3">
        {master && <input type="hidden" name="id" value={master.id} />}
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className="label text-xs">{t("settings.masterName")}</label>
            <input name="name" defaultValue={master?.name} required maxLength={60} className="field" />
          </div>
          <div>
            <label className="label text-xs">{t("settings.masterPhone")}</label>
            <input name="phone" type="tel" defaultValue={master?.phone ? formatPhone(master.phone) : ""} className="field" />
          </div>
          {master && (
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" name="active" defaultChecked={master.active} className="size-5 accent-ink" />
              {t("settings.active")}
            </label>
          )}
        </div>
        {data.services.length > 0 && (
          <fieldset>
            <legend className="label text-xs">{t("settings.masterServices")}</legend>
            <div className="flex flex-wrap gap-2">
              {data.services.map((svc) => (
                <label key={svc.id} className="flex min-h-10 items-center gap-2 rounded-lg border border-line px-3 text-sm has-[:checked]:border-ink has-[:checked]:bg-paper">
                  <input type="checkbox" name="serviceIds" value={svc.id} defaultChecked={master ? linked.includes(svc.id) : true} className="size-4 accent-ink" />
                  {locale === "ru" ? svc.nameRu : svc.nameAz}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <button className="btn-ghost">{master ? t("common.save") : t("common.add")}</button>
      </form>
    );
  }
}
