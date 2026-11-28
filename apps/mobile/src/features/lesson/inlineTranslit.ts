import type { ArText, Gender, LexiconItem } from '@app/content-schema';
import { autoTranslit, normalizeArabic, type RichPart } from '@app/core';

import { formTranslit } from './formTranslit';

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const ARABIC_LETTER = /[ء-ي]/g;
/** A tile word without the punctuation it carries (بطّال، → بطّال): the rules transliterate letters only. */
const bareWord = (w: string): string => w.replace(/[^\p{L}\p{M}]/gu, '');

/**
 * Per-word transliteration for the words of `text` (already gender-resolved) and the extra words beside it (tile
 * distractors). Pure. In order: the sentence's own `heTranslit` by position when it has as many words; the word's
 * lexicon form; and otherwise the rule-based transliteration (core `autoTranslit`, with the word's vowels when the
 * sentence's `arVocalized` lines up), so no Arabic tile is left without one (Ben's report 2026-11-03: الحمد / لله out of
 * «אִלְחַמְדִלְלַה» had none).
 */
export function wordTranslits(
  text: ArText,
  gender: Gender,
  extraWords: readonly string[],
  lexicon: Record<string, LexiconItem>,
): Map<string, string> {
  const out = new Map<string, string>();
  const ar = words(text.ar);
  const tr = words(text.heTranslit);
  const vocal = text.arVocalized ? words(text.arVocalized) : [];
  if (ar.length === tr.length) ar.forEach((w, i) => out.set(w, tr[i]!));
  for (const w of [...ar, ...extraWords]) {
    if (out.has(w)) continue;
    const at = vocal.length === ar.length ? ar.indexOf(w) : -1;
    const t = formTranslit(w, gender, lexicon) ?? autoTranslit(bareWord(w), at >= 0 ? bareWord(vocal[at]!) : undefined);
    if (t) out.set(w, t);
  }
  return out;
}

/** Every Arabic text (`ar` with its `heTranslit`) inside an exercise, gender variants included. Pure. */
export function arTextsOf(o: unknown, out: ArText[] = []): ArText[] {
  if (!o || typeof o !== 'object') return out;
  if (Array.isArray(o)) {
    for (const x of o) arTextsOf(x, out);
    return out;
  }
  const r = o as Record<string, unknown>;
  if (typeof r.ar === 'string' && typeof r.heTranslit === 'string') out.push(r as unknown as ArText);
  for (const v of Object.values(r)) arTextsOf(v, out);
  return out;
}

const key = (s: string): string[] => words(normalizeArabic(s));

/** The transliteration of `run` taken from a context text that contains it word for word, if any. */
function fromContext(run: string, context: readonly ArText[]): string | undefined {
  const want = key(run);
  if (!want.length) return undefined;
  for (const t of context) {
    const ar = key(t.ar);
    if (ar.join(' ') === want.join(' ')) return t.heTranslit;
    // A part of the sentence: only when the sentence's transliteration lines up with its words.
    const tr = words(t.heTranslit);
    if (words(t.ar).length !== ar.length || ar.length !== tr.length) continue;
    for (let i = 0; i + want.length <= ar.length; i++) {
      if (want.every((w, k) => ar[i + k] === w)) return tr.slice(i, i + want.length).join(' ');
    }
  }
  return undefined;
}

/**
 * The Hebrew transliteration shown beside Arabic quoted in an explanation (`{ar:…}` in a "למה?" note, a tip, a grammar
 * tip). Pure. The authored transliteration wins: the run as a lexicon form, then the exercise's own texts (`context`),
 * then word by word from the lexicon, and the rule-based transliteration only for the words none of those know.
 * Nothing for a single letter or a written-out suffix (ـِك, ال): those explanations are about the spelling.
 */
export function inlineTranslit(
  run: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
  context: readonly ArText[] = [],
): string | undefined {
  if ((run.match(ARABIC_LETTER)?.length ?? 0) < 2 || run.includes('ـ')) return undefined;
  const whole = formTranslit(run, gender, lexicon) ?? fromContext(run, context);
  if (whole) return trimEnd(whole);
  const parts: string[] = [];
  let unknown: string[] = [];
  const flush = () => {
    if (unknown.length) parts.push(autoTranslit(unknown.join(' ')));
    unknown = [];
  };
  for (const w of words(run)) {
    const t = formTranslit(w, gender, lexicon) ?? fromContext(w, context);
    if (t) {
      flush();
      parts.push(t);
    } else unknown.push(w);
  }
  flush();
  return trimEnd(parts.join(' '));
}

/** Sentence punctuation at the end belongs to the Hebrew around the quote, not to the transliteration. */
const trimEnd = (s: string): string | undefined => s.replace(/[\s.,،؟?!:;]+$/u, '') || undefined;

/** Hebrew vowel points (niqqud), dagesh and the shin dots: what a transliteration carries and a Hebrew meaning does not. */
const POINTED = /[\u05B0-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7]/;

/**
 * Whether the copy right after the quoted Arabic run `parts[i]` already transliterates it: a bracket that opens with
 * pointed Hebrew, for at least as many words as the run, as in `{ar:بيتي} (בֵּיתִי) = הבית שלי` or with a stressed part,
 * `{ar:انكسر} ({b:אִנְ}כַּסַר)`. Pure. The explanation then shows its own transliteration only, not the run's beside it as
 * well (the word was shown twice). A bracket with a Hebrew meaning, `{ar:الأحد} (ראשון)`, is not one, nor one that points
 * a single word of a longer run, `{ar:وإنتَ بخير} (אִנְתֶה)`. A comma ends the transliteration (`(עִנְדִי בַּרְד, יש לי
 * צינון)`), except the ones the run has itself: `{ar:لو بعرف، كان قلتلّك} (לַו בַּעְרֵף, כַּאן אֻלְתִלַּכּ)`. The reading
 * cards write it with no bracket, `{ar:باب} בַּאבּ`: then every word of it is pointed (`{ar:قال} היא "אַאל"` is not one).
 */
export function translitFollows(parts: readonly RichPart[], i: number): boolean {
  let after = '';
  for (const p of parts.slice(i + 1)) {
    if (p.type === 'ar') break;
    after += p.text;
  }
  const run = parts[i]?.text ?? '';
  const need = words(run).length;
  const inner = after.match(/^\s?\(([^)]*)/)?.[1];
  if (inner !== undefined) {
    const pieces = (run.match(/[،,]/g)?.length ?? 0) + 1;
    const first = inner.split(/[,،]/).slice(0, pieces).join(' ');
    return POINTED.test(first) && words(first).length >= need;
  }
  const next = words(after.split(/[.,،:;()=]/)[0] ?? '').slice(0, need);
  return /^\s/.test(after) && next.length === need && next.every((w) => POINTED.test(w));
}
