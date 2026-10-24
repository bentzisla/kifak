/**
 * The size of the big Arabic card of a speaking exercise (`speak`'s text to read, `say_he_to_ar`'s revealed answer), so a
 * sentence stays at most about two lines on a phone and the prompt, the card, "שמענו" and the bar fit without scrolling
 * (Ben's report 2026-10-24, u26.l4: قهوة سادة، لو سمحت. at arXL took two lines and pushed "שמענו" off the screen).
 * Counted on the letters without vowel marks: a word or a short phrase keeps arXL, a phrase arL, a sentence arM.
 */
export function answerCardSize(ar: string): 'M' | 'L' | 'XL' {
  const n = ar.replace(/[ً-ٰٟـ]/g, '').trim().length;
  if (n <= 10) return 'XL';
  if (n <= 16) return 'L';
  return 'M';
}
