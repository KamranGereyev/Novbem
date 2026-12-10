import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { processDueNotifications } from "@/lib/notifications/outbox";

/**
 * Sends due messages (confirmations, reminders 24 h and 2 h before, master notices).
 * Call every 5 minutes from the host's scheduler:
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/cron/notifications
 */
export async function POST(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await processDueNotifications(getDb());
  return NextResponse.json(result);
}
