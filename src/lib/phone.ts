import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/**
 * Normalises a phone number to E.164. Numbers without a country code are read as
 * Azerbaijani: "050 123 45 67" → "+994501234567". Returns null when invalid.
 */
export function normalizePhone(input: string, defaultCountry: "AZ" = "AZ"): string | null {
  const cleaned = input.trim();
  if (!cleaned) return null;
  const parsed = parsePhoneNumberFromString(cleaned, defaultCountry);
  if (!parsed || !parsed.isValid()) return null;
  return parsed.number;
}

/** "+994501234567" → "+994 50 123 45 67" */
export function formatPhone(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? parsed.formatInternational() : e164;
}
