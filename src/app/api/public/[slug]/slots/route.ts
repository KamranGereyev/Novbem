import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { salons } from "@/db/schema";
import { findBookingByToken, getSlots } from "@/lib/booking";
import { isLocalDate } from "@/lib/time";

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const q = req.nextUrl.searchParams;
  const serviceId = q.get("service") ?? "";
  const masterParam = q.get("master");
  const date = q.get("date");
  const token = q.get("token");
  if (!UUID.test(serviceId) || !isLocalDate(date) || (masterParam && masterParam !== "any" && !UUID.test(masterParam))) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const db = getDb();
  const [salon] = await db.select().from(salons).where(eq(salons.slug, slug));
  if (!salon) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  // When a client moves their own booking, its current time must not block the new one.
  let ignoreBookingId: string | undefined;
  if (token) {
    const found = await findBookingByToken(db, token);
    if (found && found.booking.salonId === salon.id) ignoreBookingId = found.booking.id;
  }

  const slots = await getSlots(db, {
    salon,
    serviceId,
    date,
    masterId: masterParam && masterParam !== "any" ? masterParam : null,
    ignoreBookingId,
  });
  return NextResponse.json(
    { slots: slots.map((s) => ({ start: s.start.toISOString(), masterIds: s.masterIds })) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
