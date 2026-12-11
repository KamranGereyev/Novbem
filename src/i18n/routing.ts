import { defineRouting } from "next-intl/routing";
import { ENABLED_LOCALES } from "@/config/brand";

export const routing = defineRouting({
  locales: [...ENABLED_LOCALES],
  defaultLocale: "az",
  localePrefix: "always",
});

export type AppLocale = (typeof routing.locales)[number];
