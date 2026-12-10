import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { BookingError, cancelBooking, findBookingByToken, rescheduleBooking } from "@/lib/booking";
import { rateLimit } from "@/lib/rate-limit";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("move"), start: z.iso.datetime() }),
]);

/** Client actions from the link in their confirmation: cancel or move. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (!rateLimit(`manage:${ip}`, 20, 10 * 60_000)) return NextResponse.json({ error: "RATE_LIMIT" }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });

  const db = getDb();
  const found = await findBookingByToken(db, token);
  if (!found) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  try {
    if (parsed.data.action === "cancel") {
      await cancelBooking(db, { bookingId: found.booking.id, salonId: found.salon.id, by: "client" });
    } else {
      await rescheduleBooking(db, {
        bookingId: found.booking.id,
        salon: found.salon,
        startsAt: new Date(parsed.data.start),
        by: "client",
      });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ error: e.code }, { status: 409 });
    console.error(e);
    return NextResponse.json({ error: "generic" }, { status: 500 });
  }
}
