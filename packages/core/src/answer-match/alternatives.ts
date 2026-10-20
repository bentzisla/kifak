/**
 * A lexicon text that holds two ways of saying it, separated by " / " with no `byGender` (ما بوجعني / ما بتوجعني,
 * شو هاد؟ / شو هاي؟, صرت / صار): a generated review asks for the item, so either alternative alone is the answer
 * (learner report u24.l4 warm-up, 2026-10-20: both "לא כואב לי" answers were wrong because the expected text was both).
 * Returns the alternatives, or [] when `text` is not of that shape (a frame's blank ___ never splits).
 */
export function slashAlternatives(text: string): string[] {
  if (!text.includes(' / ') || text.includes('___')) return [];
  const parts = text.split(' / ').map((p) => p.trim());
  return parts.length >= 2 && parts.every((p) => p !== '') ? parts : [];
}
