export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

export function manageBookingUrl(token: string, locale: "az" | "ru"): string {
  return `${appUrl()}/${locale}/b/${token}`;
}

export function salonBookingUrl(slug: string, locale: "az" | "ru" = "az"): string {
  return `${appUrl()}/${locale}/s/${slug}`;
}
