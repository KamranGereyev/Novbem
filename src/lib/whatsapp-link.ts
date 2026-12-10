/**
 * Link that opens WhatsApp with a ready message to the client. The salon taps "Send"
 * in its own WhatsApp, so it works today without a Meta business account.
 */
export function whatsappLink(phoneE164: string, text: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
