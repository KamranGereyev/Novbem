import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { getDb } from "@/db";
import { masterServices, masters, salons, services, workingHours } from "@/db/schema";
import { wallClockToUtc } from "@/lib/time";

export async function resetDb() {
  const db = getDb();
  await db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
  await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
  await db.execute(sql`CREATE SCHEMA public`);
  await migrate(db, { migrationsFolder: "./drizzle" });
}

export const TZ = "Asia/Baku";
export const MONDAY = "2026-12-14";
export const at = (date: string, hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return wallClockToUtc(date, h * 60 + m, TZ)!;
};

/** Salon with masters A and B, a 60-minute service, Mon–Sat 10:00–19:00. */
export async function createFixture(slug = "test-salon") {
  const db = getDb();
  const [salon] = await db.insert(salons).values({ slug, name: "Test", minNoticeMinutes: 60 }).returning();
  const [a, b] = await db
    .insert(masters)
    .values([
      { salonId: salon.id, name: "A", sortOrder: 1, phone: "+994501110001" },
      { salonId: salon.id, name: "B", sortOrder: 2 },
    ])
    .returning();
  const [haircut] = await db
    .insert(services)
    .values({ salonId: salon.id, nameAz: "Saç", nameRu: "Стрижка", durationMinutes: 60, priceMinor: 1500 })
    .returning();
  await db.insert(masterServices).values([
    { masterId: a.id, serviceId: haircut.id },
    { masterId: b.id, serviceId: haircut.id },
  ]);
  const hours = [1, 2, 3, 4, 5, 6].flatMap((weekday) =>
    [a, b].map((m) => ({ masterId: m.id, weekday, startMinute: 600, endMinute: 1140 })),
  );
  await db.insert(workingHours).values(hours);
  return { db, salon, a, b, haircut };
}
