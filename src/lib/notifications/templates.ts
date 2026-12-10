import type { Locale } from "./types";

export type TemplateKind =
  | "client_confirmation"
  | "client_reminder_24h"
  | "client_reminder_2h"
  | "client_cancelled"
  | "master_new_booking"
  | "master_cancelled";

export type TemplateData = {
  salonName: string;
  clientName: string;
  clientPhone: string;
  serviceName: string;
  masterName: string;
  /** Already formatted in the salon's zone and the message locale. */
  date: string;
  time: string;
  manageUrl: string;
};

type Templates = Record<TemplateKind, (d: TemplateData) => string>;

const az: Templates = {
  client_confirmation: (d) =>
    `${d.salonName}\nSalam, ${d.clientName}! Siz yazıldınız: ${d.serviceName}, ${d.date}, saat ${d.time}. Usta: ${d.masterName}.\nLəğv etmək və ya vaxtı dəyişmək: ${d.manageUrl}`,
  client_reminder_24h: (d) =>
    `${d.salonName}\nXatırlatma: ${d.date}, saat ${d.time} sizi gözləyirik (${d.serviceName}, usta ${d.masterName}).\nLəğv etmək və ya vaxtı dəyişmək: ${d.manageUrl}`,
  client_reminder_2h: (d) =>
    `${d.salonName}\nXatırlatma: bu gün saat ${d.time} sizi gözləyirik (${d.serviceName}, usta ${d.masterName}).`,
  client_cancelled: (d) => `${d.salonName}\n${d.date}, saat ${d.time} yazılışınız ləğv edildi.`,
  master_new_booking: (d) =>
    `Yeni yazılış: ${d.clientName} (${d.clientPhone}), ${d.serviceName}, ${d.date}, saat ${d.time}.`,
  master_cancelled: (d) =>
    `Yazılış ləğv edildi: ${d.clientName}, ${d.serviceName}, ${d.date}, saat ${d.time}.`,
};

const ru: Templates = {
  client_confirmation: (d) =>
    `${d.salonName}\nЗдравствуйте, ${d.clientName}! Вы записаны: ${d.serviceName}, ${d.date} в ${d.time}. Мастер: ${d.masterName}.\nОтменить или перенести: ${d.manageUrl}`,
  client_reminder_24h: (d) =>
    `${d.salonName}\nНапоминаем: ждём вас ${d.date} в ${d.time} (${d.serviceName}, мастер ${d.masterName}).\nОтменить или перенести: ${d.manageUrl}`,
  client_reminder_2h: (d) =>
    `${d.salonName}\nНапоминаем: ждём вас сегодня в ${d.time} (${d.serviceName}, мастер ${d.masterName}).`,
  client_cancelled: (d) => `${d.salonName}\nВаша запись на ${d.date} в ${d.time} отменена.`,
  master_new_booking: (d) =>
    `Новая запись: ${d.clientName} (${d.clientPhone}), ${d.serviceName}, ${d.date} в ${d.time}.`,
  master_cancelled: (d) => `Запись отменена: ${d.clientName}, ${d.serviceName}, ${d.date} в ${d.time}.`,
};

export function renderMessage(kind: TemplateKind, locale: Locale, data: TemplateData): string {
  return (locale === "ru" ? ru : az)[kind](data);
}

export function formatDateForMessage(instant: Date, zone: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", weekday: "long", timeZone: zone }).format(
    instant,
  );
}

export function formatTimeForMessage(instant: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: zone }).format(
    instant,
  );
}
