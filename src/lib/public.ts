import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { masterServices, masters, salons, services } from "@/db/schema";

export type PublicService = { id: string; name: string; durationMinutes: number; priceMinor: number | null };
export type PublicMaster = { id: string; name: string; serviceIds: string[] };
export type PublicSalon = {
  id: string;
  slug: string;
  name: string;
  phone: string | null;
  address: string | null;
  timezone: string;
  bookingHorizonDays: number;
  acceptsBookings: boolean;
};

/** Everything the public booking page needs, without anything private. */
export async function getPublicSalon(db: DB, slug: string, locale: "az" | "ru") {
  const [salon] = await db.select().from(salons).where(eq(salons.slug, slug));
  if (!salon) return null;

  const activeMasters = await db
    .select()
    .from(masters)
    .where(and(eq(masters.salonId, salon.id), eq(masters.active, true)))
    .orderBy(asc(masters.sortOrder), asc(masters.name));
  const links = activeMasters.length
    ? await db
        .select()
        .from(masterServices)
        .where(inArray(masterServices.masterId, activeMasters.map((m) => m.id)))
    : [];
  const svc = await db
    .select()
    .from(services)
    .where(and(eq(services.salonId, salon.id), eq(services.active, true)))
    .orderBy(asc(services.sortOrder), asc(services.nameAz));

  const offered = new Set(links.map((l) => l.serviceId));
  const publicServices: PublicService[] = svc
    .filter((s) => offered.has(s.id))
    .map((s) => ({
      id: s.id,
      name: locale === "ru" ? s.nameRu : s.nameAz,
      durationMinutes: s.durationMinutes,
      priceMinor: s.priceMinor,
    }));
  const publicMasters: PublicMaster[] = activeMasters.map((m) => ({
    id: m.id,
    name: m.name,
    serviceIds: links.filter((l) => l.masterId === m.id).map((l) => l.serviceId),
  }));

  const publicSalon: PublicSalon = {
    id: salon.id,
    slug: salon.slug,
    name: salon.name,
    phone: salon.phone,
    address: salon.address,
    timezone: salon.timezone,
    bookingHorizonDays: salon.bookingHorizonDays,
    acceptsBookings: salon.subscriptionStatus !== "cancelled",
  };
  return { salon: publicSalon, full: salon, services: publicServices, masters: publicMasters };
}
