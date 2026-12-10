import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["az", "ru"],
  defaultLocale: "az",
  localePrefix: "always",
});

export type AppLocale = (typeof routing.locales)[number];
