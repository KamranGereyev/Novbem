import { NextResponse, type NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { salons } from "@/db/schema";
import { BookingError, createBooking } from "@/lib/booking";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.object({
  serviceId: z.uuid(),
  masterId: z.uuid().nullable(),
  start: z.iso.datetime(),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().min(5).max(30),
  note: z.string().max(500).optional().nullable(),
  locale: z.enum(["az", "ru"]),
  /** Honeypot: real people never see or fill this field. */
  website: z.string().optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!rateLimit(`book:${ip}`, 10, 10 * 60_000)) {
    return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const body = parsed.data;
  if (body.website) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

  const db = getDb();
  const [salon] = await db.select().from(salons).where(eq(salons.slug, slug));
  if (!salon || salon.subscriptionStatus === "cancelled") {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  try {
    const booking = await createBooking(db, {
      salon,
      serviceId: body.serviceId,
      masterId: body.masterId,
      startsAt: new Date(body.start),
      clientName: body.name,
      clientPhone: body.phone,
      note: body.note,
      locale: body.locale,
      source: "online",
    });
    return NextResponse.json({ token: booking.manageToken }, { status: 201 });
  } catch (e) {
    if (e instanceof BookingError) {
      return NextResponse.json({ error: e.code }, { status: e.code === "NOT_FOUND" ? 404 : 409 });
    }
    console.error(e);
    return NextResponse.json({ error: "generic" }, { status: 500 });
  }
}
