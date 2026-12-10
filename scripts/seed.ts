/**
 * SAMPLE DATA for local development only. Not the pilot salon's real data:
 * prices are left empty and working hours are invented. Durations follow what the
 * pilot salon owner said (haircut ~1 h, beard 30–45 min, haircut + beard 1 h 30,
 * kids' haircut 30–40 min); where a range was given, the upper value is used.
 *
 *   npm run db:seed            (wipes and recreates the sample salon)
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import { eq } from "drizzle-orm";
import { hash } from "@node-rs/argon2";
import { getDb, closeDb } from "../src/db";
import { masterServices, masters, memberships, salons, services, users, workingHours } from "../src/db/schema";

const SLUG = "numune";
const PASSWORD = "salon12345";

async function main() {
  const db = getDb();
  await db.delete(salons).where(eq(salons.slug, SLUG));
  for (const email of ["owner@example.com", "usta1@example.com"]) await db.delete(users).where(eq(users.email, email));

  const [salon] = await db
    .insert(salons)
    .values({
      slug: SLUG,
      name: "Nümunə Bərbərxana",
      phone: "+994501234567",
      address: "Bakı (nümunə ünvan)",
      trialEndsAt: new Date(Date.now() + 30 * 86_400_000),
    })
    .returning();

  const ms = await db
    .insert(masters)
    .values([
      { salonId: salon.id, name: "Usta 1 (nümunə)", sortOrder: 1 },
      { salonId: salon.id, name: "Usta 2 (nümunə)", sortOrder: 2 },
      { salonId: salon.id, name: "Usta 3 (nümunə)", sortOrder: 3 },
    ])
    .returning();

  const svc = await db
    .insert(services)
    .values([
      { salonId: salon.id, nameAz: "Saç kəsimi", nameRu: "Стрижка", durationMinutes: 60, sortOrder: 1 },
      { salonId: salon.id, nameAz: "Saqqal", nameRu: "Борода", durationMinutes: 45, sortOrder: 2 },
      { salonId: salon.id, nameAz: "Saç kəsimi + saqqal", nameRu: "Стрижка + борода", durationMinutes: 90, sortOrder: 3 },
      { salonId: salon.id, nameAz: "Uşaq saç kəsimi", nameRu: "Детская стрижка", durationMinutes: 40, sortOrder: 4 },
    ])
    .returning();

  await db.insert(masterServices).values(ms.flatMap((m) => svc.map((s) => ({ masterId: m.id, serviceId: s.id }))));

  // Sample schedule: Mon–Sat 10:00–20:00, Sunday off; master 3 has a lunch break.
  await db.insert(workingHours).values(
    ms.flatMap((m, i) =>
      [1, 2, 3, 4, 5, 6].flatMap((weekday) =>
        i === 2
          ? [
              { masterId: m.id, weekday, startMinute: 600, endMinute: 780 },
              { masterId: m.id, weekday, startMinute: 840, endMinute: 1200 },
            ]
          : [{ masterId: m.id, weekday, startMinute: 600, endMinute: 1200 }],
      ),
    ),
  );

  const passwordHash = await hash(PASSWORD);
  const [owner] = await db.insert(users).values({ email: "owner@example.com", name: "Sahib (nümunə)", passwordHash }).returning();
  await db.insert(memberships).values({ userId: owner.id, salonId: salon.id, role: "owner" });
  const [m1] = await db.insert(users).values({ email: "usta1@example.com", name: "Usta 1", passwordHash }).returning();
  await db.insert(memberships).values({ userId: m1.id, salonId: salon.id, role: "master", masterId: ms[0].id });

  console.log(`Sample salon: /az/s/${SLUG}`);
  console.log(`Owner login: owner@example.com / ${PASSWORD}`);
  console.log(`Master login: usta1@example.com / ${PASSWORD}`);
  await closeDb();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
