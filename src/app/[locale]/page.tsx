import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BRAND } from "@/config/brand";
import { LocaleSwitch } from "@/components/LocaleSwitch";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  return (
    <main className="min-h-dvh bg-ink text-white">
      <div className="mx-auto flex max-w-3xl flex-col px-5 pb-16 pt-6">
        <header className="flex items-center justify-between">
          <span className="h-display text-lg">{BRAND.name}</span>
          <LocaleSwitch tone="dark" />
        </header>
        <h1 className="h-display mt-20 max-w-xl text-[34px] leading-[1.1] sm:text-5xl">{t("title")}</h1>
        <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/80">{t("lead")}</p>
        <ul className="mt-8 space-y-2 text-white/90">
          {(["point1", "point2", "point3"] as const).map((k) => (
            <li key={k} className="flex gap-3">
              <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-brass" />
              {t(k)}
            </li>
          ))}
        </ul>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/register" className="btn-accent">
            {t("register")}
          </Link>
          <Link href="/login" className="btn border border-white/30 text-white hover:border-white">
            {t("login")}
          </Link>
        </div>
      </div>
      <div className="pole" aria-hidden />
    </main>
  );
}
