/**
 * Hebrew copy split into words for tap-to-gloss. Pure (no React Native) so the decision is unit-tested.
 *
 * `glossable: false` is for system copy (the fixed instruction line of an exercise: "מה שמעתם?", "השלימו את המשפט"):
 * the learner never wants to translate the app's own instructions, yet words like "מה" are lexicon words once
 * introduced, so the whole string is returned as one plain part and no word can open a gloss.
 */
export function hebrewGlossParts(text: string, glossable = true): { token: string; display: string }[] {
  if (!glossable) return text ? [{ token: '', display: text }] : [];
  const out: { token: string; display: string }[] = [];
  for (const bit of text.split(/(\s+)/)) {
    if (!bit) continue;
    if (/^\s+$/.test(bit)) {
      out.push({ token: '', display: bit });
      continue;
    }
    const token = bit.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    out.push({ token, display: bit });
  }
  return out;
}
