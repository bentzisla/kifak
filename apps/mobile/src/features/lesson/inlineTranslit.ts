import type { ArText, Gender, LexiconItem } from '@app/content-schema';
import { autoTranslit, normalizeArabic, slashAlternatives, type RichPart } from '@app/core';

import { chunkWordTranslit, formTranslit, isHomograph, vowelledFormTranslit } from './formTranslit';

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);
const ARABIC_LETTER = /[ء-ي]/g;
/** A tile word without the punctuation it carries (بطّال، → بطّال): the rules transliterate letters only. */
const bareWord = (w: string): string => w.replace(/[^\p{L}\p{M}]/gu, '');

/** Arabic letters that take the ל of ال into themselves (אִסּוּא for السوق, not אִלְסוּא): the sun letters. */
const SUN_LETTERS = new Set([...'تثدذرزسشصضطظلن']);
const DAGESH = '\u05BC';

/**
 * The transliteration of ال + a word the lexicon knows without it (البنك, السوق, الطاولة), built the way the course
 * writes it: אִלְ before the word (אִלְבַּנְכּ), or for a sun letter אִ and the letter doubled (אִסּוּא, אִטַּאוְלֶה). Pure;
 * undefined for any other word.
 */
export function definiteTranslit(w: string, gender: Gender, lexicon: Record<string, LexiconItem>): string | undefined {
  const bare = bareWord(w);
  if (!bare.startsWith('ال')) return undefined;
  const rest = bare.slice(2);
  const letters = rest.match(ARABIC_LETTER) ?? [];
  if (letters.length < 3) return undefined; // الله is a word of its own, not ال + له
  const t = vowelledFormTranslit(rest, gender, lexicon) ?? chunkWordTranslit(rest, gender, lexicon);
  if (!t || /[\s/]/.test(t)) return undefined;
  if (!SUN_LETTERS.has(letters[0]!)) return `אִלְ${t}`;
  const first = t.match(/^([א-ת])([\u05B0-\u05C7]*)/u);
  if (!first) return undefined;
  return `אִ${first[1]}${first[2]!.includes(DAGESH) ? '' : DAGESH}${t.slice(1)}`;
}

/**
 * Per-word transliteration for the words of `text` (already gender-resolved) and the extra words beside it (tile
 * distractors). Pure. In order: the sentence's own `heTranslit` by position when it has as many words; the word's
 * lexicon form; the rule-based transliteration with the word's vowels when the sentence's `arVocalized` lines up; the
 * word with ال of a word the lexicon knows (`definiteTranslit`); the word as a word of a lexicon chunk
 * (`chunkWordTranslit`); and otherwise the rule-based transliteration (core `autoTranslit`), so no Arabic tile is left
 * without one (Ben's report 2026-11-03: الحمد / لله out of «אִלְחַמְדִלְלַה» had none).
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
    const t =
      formTranslit(w, gender, lexicon) ??
      (at >= 0 ? autoTranslit(bareWord(w), bareWord(vocal[at]!)) : undefined) ??
      definiteTranslit(w, gender, lexicon) ??
      chunkWordTranslit(w, gender, lexicon) ??
      autoTranslit(bareWord(w));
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

/** Fatha, damma, kasra: the marks a course text writes to tell one form from another (the f of سمحتِ, عندِك, وصلكِ). */
const SHORT_VOWELS = /[َ-ِ]/g;
/**
 * The words of `s` normalized (hamza forms, shadda and the other marks left out), each with the short vowels written on
 * it: «لو سمحت», the m form, is not the «لو سمحتِ» of an f example, nor وصلكِ the وصلك of an m one.
 */
const key = (s: string): string[] =>
  words(s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' '))
    .map((w) => normalizeArabic(w) + (w.match(SHORT_VOWELS) ?? []).join(''))
    .filter(Boolean);
/** The words of `s` as written, vowels kept, without the punctuation they carry. */
const exactKey = (s: string): string[] => words(s.normalize('NFC')).map(bareWord).filter(Boolean);

/** A context text written as two forms («سكّر / سكّري», «סַכֵּר / סַכְּרִי»), as each form on its own, so that one lines up. */
const slashSplit = (t: ArText): ArText[] => {
  const ars = slashAlternatives(t.ar);
  const trs = slashAlternatives(t.heTranslit);
  return ars.length >= 2 && ars.length === trs.length ? ars.map((ar, i) => ({ ar, heTranslit: trs[i]! })) : [t];
};

/**
 * The transliteration of `run` taken from a context text that contains it word for word, if any: first one written as
 * the run is, its vowels included (بحكيكِ is the f form of «بحكيك / بحكيكِ», not the first form that matches without
 * them), then one that matches with the hamza forms and the shadda left out, but not a short vowel written on one word
 * and not on the other (`key`).
 */
function fromContext(run: string, context: readonly ArText[]): string | undefined {
  return matchIn(run, context, exactKey) ?? matchIn(run, context, key);
}

function matchIn(run: string, context: readonly ArText[], key: (s: string) => string[]): string | undefined {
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
 * tip). Pure. The authored transliteration wins: the longest stretch of the run, the whole run first, that is a lexicon
 * form or a part of the exercise's own texts (`context`; first for a homograph, سكّر of «سكّر الباب», which the lexicon
 * reads as sugar too); then, for a single word, the word with ال of a lexicon word (`definiteTranslit`) or a word of a
 * lexicon chunk (`chunkWordTranslit`); and the rule-based transliteration only for the words none of those know. Each
 * part keeps the run's own punctuation (، as a comma), not its source's (the ? of «בְּתִחְכִּי?» mid-sentence). Nothing
 * for a single letter or a written-out suffix (ـِك, ال): those explanations are about the spelling.
 */
export function inlineTranslit(
  run: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
  context: readonly ArText[] = [],
): string | undefined {
  if ((run.match(ARABIC_LETTER)?.length ?? 0) < 2 || run.includes('ـ')) return undefined;
  const texts = context.flatMap(slashSplit);
  const authored = (seg: string): string | undefined =>
    isHomograph(seg, lexicon)
      ? (fromContext(seg, texts) ?? formTranslit(seg, gender, lexicon))
      : (formTranslit(seg, gender, lexicon) ?? fromContext(seg, texts));
  const guessed = (w: string): string | undefined =>
    definiteTranslit(w, gender, lexicon) ?? chunkWordTranslit(w, gender, lexicon);
  const ws = words(run);
  const parts: string[] = [];
  let unknown: string[] = [];
  const flush = () => {
    if (unknown.length) parts.push(autoTranslit(unknown.join(' ')));
    unknown = [];
  };
  for (let i = 0; i < ws.length; ) {
    let n = ws.length - i;
    let t: string | undefined;
    for (; n >= 1; n--) {
      const seg = ws.slice(i, i + n).join(' ');
      t = authored(seg) ?? (n === 1 ? guessed(seg) : undefined);
      if (t) break;
    }
    if (t) {
      flush();
      parts.push(punctuated(t, ws[i + n - 1]!));
      i += n;
    } else {
      unknown.push(ws[i]!);
      i += 1;
    }
  }
  flush();
  return trimEnd(parts.join(' ').replace(/،/g, ',').replace(/؟/g, '?').replace(/؛/g, ';'));
}

/** A part's transliteration with the punctuation its last Arabic word has after it, in place of the one it came with. */
function punctuated(tr: string, lastWord: string): string {
  const mark = lastWord.match(/[.,،؟?!:;…]+$/u)?.[0] ?? '';
  return tr.replace(/[\s.,،؟?!:;…]+$/u, '') + mark;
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
