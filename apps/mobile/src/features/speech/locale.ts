/**
 * Locale choice for the device speech recognizer (ADR 0004): ar-PS first, then the other Levantine locales
 * the device offers, then generic `ar`. Pure, so it can be unit-tested.
 */
export const LOCALE_PREFERENCE = ['ar-PS', 'ar-JO', 'ar-LB', 'ar-SY', 'ar-IL', 'ar'] as const;

const norm = (l: string) => l.replace('_', '-').toLowerCase();

/** The best supported locale (returned in the device's own spelling), or undefined when no Arabic locale is supported. */
export function pickArabicLocale(supported: readonly string[]): string | undefined {
  for (const want of LOCALE_PREFERENCE) {
    const hit = supported.find((s) => norm(s) === norm(want));
    if (hit) return hit.replace('_', '-');
  }
  return undefined;
}

export function includesLocale(list: readonly string[], locale: string): boolean {
  return list.some((l) => norm(l) === norm(locale));
}
