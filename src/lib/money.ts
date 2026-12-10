/** 1250 → "12.50 ₼"; null → null */
export function formatAzn(minor: number | null | undefined): string | null {
  if (minor == null) return null;
  const value = minor / 100;
  const text = Number.isInteger(value) ? String(value) : value.toFixed(2);
  return `${text} ₼`;
}

/** "12,5" | "12.50" → 1250; "" → null; invalid → undefined */
export function parseAzn(input: string): number | null | undefined {
  const s = input.trim().replace(",", ".");
  if (!s) return null;
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}
