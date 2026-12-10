export type Locale = "az" | "ru";

export type OutgoingMessage = {
  /** E.164 phone number of the recipient. */
  to: string;
  text: string;
  locale: Locale;
};

export type SendResult = { ok: true } | { ok: false; error: string };

/**
 * A way to deliver messages. "log" prints them; a WhatsApp Cloud API channel can be
 * added later as another implementation without touching the booking code.
 */
export interface NotificationChannel {
  readonly name: string;
  send(message: OutgoingMessage): Promise<SendResult>;
}
