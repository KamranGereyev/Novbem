"use client";
import { useLocale } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export function LocaleSwitch({ tone = "light" }: { tone?: "light" | "dark" }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  if (routing.locales.length < 2) return null;
  const base = tone === "dark" ? "text-white/70 hover:text-white" : "text-mute hover:text-ink";
  const active = tone === "dark" ? "text-white" : "text-ink";
  return (
    <div className="flex items-center gap-1 text-sm font-medium" role="group" aria-label="Language">
      {routing.locales.map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={l === locale}
          onClick={() => {
            const q = window.location.search.slice(1);
            router.replace(q ? `${pathname}?${q}` : pathname, { locale: l });
          }}
          className={`min-h-9 rounded-md px-2 ${l === locale ? `${active} underline underline-offset-4` : base}`}
        >
          {l === "az" ? "AZ" : "RU"}
        </button>
      ))}
    </div>
  );
}
