const ERROR_CODES = [
  "SLOT_TAKEN",
  "OUTSIDE_HOURS",
  "INVALID_PHONE",
  "INVALID_INPUT",
  "NOT_FOUND",
  "TOO_LATE",
  "RATE_LIMIT",
] as const;

/** Maps an error code from the URL to a message key, so unknown values never reach the page. */
export function errorKey(code: string | undefined | null): string | null {
  if (!code) return null;
  return (ERROR_CODES as readonly string[]).includes(code) ? `errors.${code}` : "errors.generic";
}
