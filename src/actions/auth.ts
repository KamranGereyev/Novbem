"use server";
import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getDb } from "@/db";
import { salons, users, memberships } from "@/db/schema";
import { clientIp, createSession, destroySession, hashPassword, verifyPassword } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { slugify } from "@/lib/slug";
import { SALON_DEFAULTS } from "@/config/brand";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function loginAction(form: FormData) {
  const locale = await getLocale();
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!rateLimit(`login:${await clientIp()}:${email}`, 10, 15 * 60_000)) {
    return redirect({ href: "/login?error=RATE_LIMIT", locale });
  }
  const [user] = await getDb().select().from(users).where(eq(users.email, email));
  if (!user || !(await verifyPassword(user.passwordHash, password))) {
    return redirect({ href: "/login?error=invalid", locale });
  }
  await createSession(user.id);
  return redirect({ href: "/dashboard", locale });
}

export async function registerAction(form: FormData) {
  const locale = await getLocale();
  const name = str(form, "name").slice(0, 80);
  const salonName = str(form, "salonName").slice(0, 80);
  const email = str(form, "email").toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!rateLimit(`register:${await clientIp()}`, 5, 60 * 60_000)) {
    return redirect({ href: "/register?error=RATE_LIMIT", locale });
  }
  if (!name || !salonName || !/^\S+@\S+\.\S+$/.test(email)) {
    return redirect({ href: "/register?error=INVALID_INPUT", locale });
  }
  if (password.length < 8) return redirect({ href: "/register?error=weakPassword", locale });

  const db = getDb();
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (existing) return redirect({ href: "/register?error=emailTaken", locale });

  const passwordHash = await hashPassword(password);
  const userId = await db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ email, name, passwordHash }).returning();
    const base = slugify(salonName);
    let slug = base;
    for (let i = 2; ; i++) {
      const [taken] = await tx.select({ id: salons.id }).from(salons).where(eq(salons.slug, slug));
      if (!taken) break;
      slug = `${base}-${i}`;
    }
    const [salon] = await tx
      .insert(salons)
      .values({
        name: salonName,
        slug,
        timezone: SALON_DEFAULTS.timezone,
        slotStepMinutes: SALON_DEFAULTS.slotStepMinutes,
        bookingHorizonDays: SALON_DEFAULTS.bookingHorizonDays,
        minNoticeMinutes: SALON_DEFAULTS.minNoticeMinutes,
        trialEndsAt: new Date(Date.now() + SALON_DEFAULTS.trialDays * 86_400_000),
      })
      .returning();
    await tx.insert(memberships).values({ userId: user.id, salonId: salon.id, role: "owner" });
    return user.id;
  });
  await createSession(userId);
  return redirect({ href: "/dashboard/settings", locale });
}

export async function logoutAction() {
  const locale = await getLocale();
  await destroySession();
  return redirect({ href: "/login", locale });
}
