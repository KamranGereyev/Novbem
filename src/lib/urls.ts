export function appUrl(): string {
  // On Vercel the production address is known without extra setup; APP_URL still wins (own domain).
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const url = process.env.APP_URL || (vercel ? `https://${vercel}` : "http://localhost:3000");
  return url.replace(/\/$/, "");
}

export function manageBookingUrl(token: string, locale: "az" | "ru"): string {
  return `${appUrl()}/${locale}/b/${token}`;
}

export function salonBookingUrl(slug: string, locale: "az" | "ru" = "az"): string {
  return `${appUrl()}/${locale}/s/${slug}`;
}
