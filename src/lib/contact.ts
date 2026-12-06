/**
 * Single source of truth for Akçay Palet's contact channels. Every channel row
 * in the UI reads from this file; setting a value to `null` hides that row.
 */
export const CONTACT = {
  /** Digits only, country code first, no "+", no spaces — e.g. "905XXXXXXXXX". */
  whatsappNumber: "905319275599" as string | null,
  /** Display + tel: href format — e.g. "+90 5XX XXX XX XX". */
  phone: "+90 531 927 55 99" as string | null,
  email: "sevkiakcay@gmail.com" as string | null,
};

export function whatsappUrl(prefilledMessage?: string): string | null {
  if (!CONTACT.whatsappNumber) return null;
  const text = prefilledMessage ? `?text=${encodeURIComponent(prefilledMessage)}` : "";
  return `https://wa.me/${CONTACT.whatsappNumber}${text}`;
}
