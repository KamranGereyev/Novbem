import type { NotificationChannel, OutgoingMessage, SendResult } from "../types";

/** Development channel: writes messages to the server log instead of sending them. */
export class LogChannel implements NotificationChannel {
  readonly name = "log";
  readonly sent: OutgoingMessage[] = [];

  async send(message: OutgoingMessage): Promise<SendResult> {
    this.sent.push(message);
    console.info(`[notify:log] to=${message.to} locale=${message.locale}\n${message.text}`);
    return { ok: true };
  }
}
