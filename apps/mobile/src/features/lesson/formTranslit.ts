import type { ArText, Gender, LexiconItem } from '@app/content-schema';
import { allForms, itemsForArabic, normalizeArabic, resolveGender, slashAlternatives } from '@app/core';

/** Keeps vowel marks (they tell إنتَ from إنتِ) but drops punctuation, so «وإنتِ؟» equals «وإنتِ». Pure. */
const formKey = (s: string): string =>
  s
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Same as formKey but only trailing marks are dropped, so a frame with a blank (___، وإنتِ) differs from the bare chunk. */
const tightKey = (s: string): string => s.replace(/[\s؟?!.،,]+$/u, '').trim();

const GENDERS = ['m', 'f'] as const;

/**
 * The forms of an item written as two with no `byGender` (נקי / נקייה: «نضيف / نضيفة», «נְצ'ִיף / נְצ'ִיפֶה»), each with its
 * own transliteration; [] for any other item.
 */
function slashParts(text: ArText): ArText[] {
  if (text.byGender) return [];
  const ars = slashAlternatives(text.ar);
  const trs = slashAlternatives(text.heTranslit);
  return ars.length >= 2 && ars.length === trs.length ? ars.map((ar, i) => ({ ar, heTranslit: trs[i]! })) : [];
}

/**
 * Which of an item's two forms was shown: the one spelled so with its vowel marks, then the one spelled so once
 * normalized; when both are (كيفك for «كيفَك؟ / كيفِك؟»), the learner's gender, as the course writes them m / f.
 */
function shownPart(parts: readonly ArText[], ar: string, gender: Gender): ArText | undefined {
  for (const same of [(a: string) => formKey(a) === formKey(ar), (a: string) => normalizeArabic(a) === normalizeArabic(ar)]) {
    const hits = parts.filter((p) => same(p.ar));
    if (hits.length === 1) return hits[0];
    if (hits.length === 2 && parts.length === 2) return parts[gender === 'm' ? 0 : 1];
  }
  return undefined;
}

/**
 * Hebrew transliteration of an Arabic word/phrase if it is a lexicon form. For an item with gender variants the
 * variant that was SHOWN decides (vowel marks first, then the normalized spelling); the learner's gender only breaks
 * a tie when neither or both variants match. An item written as two forms («نضيف / نضيفة») gives the one shown, not both.
 */
export function formTranslit(
  ar: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
): string | undefined {
  // Several items can share a normalized spelling (the frame «___، وإنتِ؟» and the chunk «وإنتِ؟»): prefer the one whose
  // own form is spelled exactly like what is shown.
  const items = itemsForArabic([ar], lexicon).flatMap((id) => (lexicon[id] ? [lexicon[id]!] : []));
  const item =
    items.find((it) => [...allForms(it.text), ...slashParts(it.text)].some((f) => tightKey(f.ar) === tightKey(ar))) ??
    items[0];
  if (!item) return undefined;
  const variants = item.text.byGender;
  if (variants?.m && variants.f) {
    const exact = GENDERS.filter((g) => formKey(variants[g]!.ar) === formKey(ar));
    if (exact.length === 1) return variants[exact[0]!]!.heTranslit;
    const loose = GENDERS.filter((g) => normalizeArabic(variants[g]!.ar) === normalizeArabic(ar));
    if (loose.length === 1) return variants[loose[0]!]!.heTranslit;
  }
  const parts = slashParts(item.text);
  if (parts.length && formKey(item.text.ar) !== formKey(ar)) {
    const part = shownPart(parts, ar, gender);
    if (part) return part.heTranslit;
  }
  return resolveGender(item.text, gender).heTranslit;
}

/**
 * Whether lexicon items spelled exactly like `ar` read differently (سكّر: סֻכַּר "sugar" and סַכֵּר "close!"; أكل: אַכֶל
 * "food" and אַכַל "he ate"), so that the lexicon alone cannot tell which one a text means. Pure.
 */
export function isHomograph(ar: string, lexicon: Record<string, LexiconItem>): boolean {
  const reads = new Set<string>();
  for (const id of itemsForArabic([ar], lexicon)) {
    const item = lexicon[id];
    if (!item) continue;
    for (const f of [...allForms(item.text), ...slashParts(item.text)]) {
      if (tightKey(f.ar) === tightKey(ar)) reads.add(tightKey(f.heTranslit));
    }
  }
  return reads.size > 1;
}

/** A vowel mark (fatha, damma, kasra, their tanween, sukun), not the shadda: a text that has one says how it is read. */
const VOWEL_MARK = /[\u064B-\u0650\u0652]/;

/** A word's own key for `lexiconWords`: its letters and vowel marks, no punctuation. */
const wordKey = (w: string): string => formKey(w).replace(/\s+/g, '');

type WordReading = { tr: string; gender?: Gender; n: number };
const wordsCache = new WeakMap<object, { exact: Map<string, WordReading[]>; loose: Map<string, WordReading[]> }>();

/**
 * Every word of the lexicon's chunks and frames with the transliteration its item gives it, where an item's words and
 * its transliteration's words line up one to one (بدّي of «ما بدّي شي», «מַא בִּדִּי שִי»), by exact spelling and by
 * normalized spelling, each with how many items read it so and the gender of the variant it came from. Cached per
 * lexicon object.
 */
function lexiconWords(lexicon: Record<string, LexiconItem>) {
  let idx = wordsCache.get(lexicon);
  if (idx) return idx;
  const exact = new Map<string, WordReading[]>();
  const loose = new Map<string, WordReading[]>();
  const add = (map: Map<string, WordReading[]>, key: string, tr: string, gender: Gender | undefined) => {
    if (!key) return;
    const list = map.get(key) ?? [];
    const same = list.find((r) => r.tr === tr && r.gender === gender);
    if (same) same.n += 1;
    else list.push({ tr, gender, n: 1 });
    map.set(key, list);
  };
  for (const item of Object.values(lexicon)) {
    const v = item.text.byGender;
    const parts = slashParts(item.text);
    const forms: { f: ArText; g?: Gender }[] =
      v?.m && v.f
        ? [
            { f: resolveGender(item.text, 'm'), g: 'm' },
            { f: resolveGender(item.text, 'f'), g: 'f' },
          ]
        : (parts.length ? parts : [item.text]).map((f) => ({ f }));
    for (const { f, g } of forms) {
      const ars = f.ar.split(/\s+/).filter(Boolean);
      const trs = f.heTranslit.split(/\s+/).filter(Boolean);
      if (ars.length < 2 || ars.length !== trs.length) continue;
      ars.forEach((w, i) => {
        if (w.includes('_') || trs[i]!.includes('_')) return;
        // A word ending in ة before another word may be read -it there (غرفة النوم, ע'ֻרְפִת אִנּוֹם): not its own reading.
        if (i < ars.length - 1 && /ة[^\p{L}]*$/u.test(w)) return;
        const tr = trs[i]!.replace(/[\s.,،؟?!:;]+$/u, '');
        if (!tr) return;
        add(exact, wordKey(w), tr, g);
        add(loose, normalizeArabic(w), tr, g);
      });
    }
  }
  idx = { exact, loose };
  wordsCache.set(lexicon, idx);
  return idx;
}

/**
 * Hebrew transliteration of one Arabic word that is not a lexicon item by itself but is a word of the lexicon's chunks
 * and frames (`lexiconWords`): بدّي, عندي, مش. The spelling with its vowel marks first, then the normalized one; of
 * several readings the learner's gender's (or a neutral one), then the most common. Undefined for a word with no reading.
 */
export function chunkWordTranslit(
  w: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
): string | undefined {
  const { exact, loose } = lexiconWords(lexicon);
  const mostCommon = (list: readonly WordReading[]) => [...list].sort((a, b) => b.n - a.n)[0]?.tr;
  // Spelled exactly so (حالِك): that reading, whatever the learner's gender.
  const same = mostCommon(exact.get(wordKey(w)) ?? []);
  if (same) return same;
  // A word written with its vowels (الضُّهر, noon) is not read as another word spelled with the same letters (ضهر, back).
  if (VOWEL_MARK.test(w)) return undefined;
  const loosely = loose.get(normalizeArabic(w)) ?? [];
  return mostCommon(loosely.filter((r) => r.gender === undefined || r.gender === gender)) ?? mostCommon(loosely);
}

/**
 * `formTranslit` for a word written with its vowels only when a lexicon form is spelled exactly so, vowels included:
 * الضُّهر (noon) is not ضهر (back). A word with no vowel mark is looked up as `formTranslit` does.
 */
export function vowelledFormTranslit(
  ar: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
): string | undefined {
  if (!VOWEL_MARK.test(ar)) return formTranslit(ar, gender, lexicon);
  const exact = itemsForArabic([ar], lexicon).some((id) => {
    const item = lexicon[id];
    return !!item && [...allForms(item.text), ...slashParts(item.text)].some((f) => formKey(f.ar) === formKey(ar));
  });
  return exact ? formTranslit(ar, gender, lexicon) : undefined;
}
