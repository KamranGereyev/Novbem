import type { NotificationChannel } from "../types";
import { LogChannel } from "./log";

/**
 * Picks the channel from NOTIFY_CHANNEL. To add WhatsApp later: implement
 * NotificationChannel (e.g. channels/whatsapp-cloud.ts using approved message templates)
 * and return it here for NOTIFY_CHANNEL=whatsapp.
 */
export function getChannel(): NotificationChannel {
  const name = process.env.NOTIFY_CHANNEL ?? "log";
  switch (name) {
    case "log":
      return new LogChannel();
    default:
      throw new Error(`Unknown NOTIFY_CHANNEL "${name}"`);
  }
}
