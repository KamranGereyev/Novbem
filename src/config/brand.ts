/**
 * Product name and brand settings live here only.
 * The final name is not chosen yet (options: Növbəm, Vaxtım, Qayçı).
 * Change BRAND.name (or set NEXT_PUBLIC_BRAND_NAME) and the whole app follows.
 */
export const BRAND = {
  name: process.env.NEXT_PUBLIC_BRAND_NAME ?? "Növbəm",
  supportPhone: process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "",
} as const;

/** Defaults for a newly created salon. Every value is editable in the salon settings. */
/**
 * Languages shown in the app. Russian texts stay in messages/ru.json:
 * add "ru" here to bring the Russian version back.
 */
export const ENABLED_LOCALES = ["az"] as const;

export const SALON_DEFAULTS = {
  timezone: "Asia/Baku",
  slotStepMinutes: 15,
  bookingHorizonDays: 30,
  minNoticeMinutes: 60,
  trialDays: 30,
} as const;
