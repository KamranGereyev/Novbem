import "server-only";
import { cookies, headers } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { hash, verify } from "@node-rs/argon2";
import { getDb } from "@/db";
import { memberships, salons, sessions, users } from "@/db/schema";
import { randomToken, sha256 } from "./tokens";

const COOKIE = "sid";
const SESSION_DAYS = 30;

export async function hashPassword(password: string) {
  return hash(password);
}

export async function verifyPassword(passwordHash: string, password: string) {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

export async function createSession(userId: string) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await getDb().insert(sessions).values({ id: sha256(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await getDb().delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

export async function getCurrentUser() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [row] = await getDb()
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())));
  return row?.user ?? null;
}

export type MemberContext = {
  user: typeof users.$inferSelect;
  salon: typeof salons.$inferSelect;
  role: "owner" | "master";
  /** Set for masters: they only see and edit their own bookings and schedule. */
  masterId: string | null;
  isOwner: boolean;
};

/** The signed-in user's salon membership (first one; several salons per user can come later). */
export async function getMember(): Promise<MemberContext | null> {
  const user = await getCurrentUser();
  if (!user) return null;
  const [row] = await getDb()
    .select({ m: memberships, salon: salons })
    .from(memberships)
    .innerJoin(salons, eq(salons.id, memberships.salonId))
    .where(eq(memberships.userId, user.id))
    .limit(1);
  if (!row) return null;
  return { user, salon: row.salon, role: row.m.role, masterId: row.m.masterId, isOwner: row.m.role === "owner" };
}

export function isPlatformAdmin(email: string): boolean {
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
}
