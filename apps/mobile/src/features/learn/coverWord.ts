/**
 * The Arabic on a unit's cover in the Path: one word that fits, never a clipped phrase ("شو الوض…"). The unit's first
 * new item when it is a single word; otherwise its first single-word item; otherwise the first item. A two-form item
 * ("ممتاز / تمام", "فاهم / فاهمة") shows its first form.
 */
export function coverWord(arabicOfNewItems: readonly string[]): string | undefined {
  const forms = arabicOfNewItems.map((ar) => ar.split(' / ')[0]!.trim()).filter((ar) => ar.length > 0);
  return forms.find((ar) => !/\s/.test(ar)) ?? forms[0];
}
