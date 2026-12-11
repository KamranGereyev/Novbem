import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getMember, isPlatformAdmin } from "@/lib/auth";
import { BRAND } from "@/config/brand";
import { LocaleSwitch } from "@/components/LocaleSwitch";
import { DashNav } from "@/components/dashboard/DashNav";
import { CopyLink } from "@/components/dashboard/CopyLink";
import { logoutAction } from "@/actions/auth";
import { salonBookingUrl } from "@/lib/urls";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const locale = (await getLocale()) as "az" | "ru";
  const m = await getMember();
  if (!m) return redirect({ href: "/login", locale });
  const t = await getTranslations("nav");
  const tc = await getTranslations("common");
  const items = [
    { href: "/dashboard", label: t("calendar") },
    ...(m.isOwner ? [{ href: "/dashboard/clients", label: t("clients") }] : []),
    { href: "/dashboard/schedule", label: t("schedule") },
    { href: "/dashboard/stats", label: t("stats") },
    ...(m.isOwner ? [{ href: "/dashboard/settings", label: t("settings") }] : []),
    ...(isPlatformAdmin(m.user.email) ? [{ href: "/dashboard/admin", label: t("admin") }] : []),
  ];
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <span className="h-display min-w-0 flex-1 truncate text-[17px]" title={BRAND.name}>
            {m.salon.name}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <CopyLink url={salonBookingUrl(m.salon.slug, locale)} label={t("bookingLink")} />
            <LocaleSwitch tone="dark" />
            <form action={logoutAction}>
              <button className="min-h-9 rounded-md px-2 text-sm text-white/70 hover:text-white">{tc("logout")}</button>
            </form>
          </div>
        </div>
        <DashNav items={items} />
      </header>
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-5">{children}</main>
    </div>
  );
}
