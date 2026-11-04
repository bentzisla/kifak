import type { ArText, Gender, LexiconItem } from '@app/content-schema';
import { autoTranslit, normalizeArabic } from '@app/core';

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
