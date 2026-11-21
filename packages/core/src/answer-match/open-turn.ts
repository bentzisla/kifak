/**
 * An unscripted checkpoint turn (open item I44, ADR 0027 recommendation 6): the learner answers a character's open
 * question in their own words, so there is no sentence to compare with. It is judged leniently: an answer of at least
 * `OPEN_MIN_WORDS` words, `OPEN_MIN_KNOWN` of them words the course uses (with a clitic و / ب / ع / ل / ال taken off),
 * passes. Anything shorter is a miss, which the learner can still accept with "I said it right". Pure, for the engine
 * and for the live speech check in the app (both must agree).
 */
import { normalizeArabic } from './arabic';
import type { SpeechResult } from './match';
import { normalizeTranslit } from './translit';

export const OPEN_MIN_WORDS = 3;
export const OPEN_MIN_KNOWN = 2;

const AR_PREFIXES = ['وبال', 'وال', 'بال', 'عال', 'لل', 'ال', 'و', 'ب', 'ع', 'ل', 'ف'];
const HE_PREFIXES = ['וּבִּל', 'וּאִל', 'בִּל', 'אִל', 'וּ', 'וְ', 'בּ', 'ב', 'ע', 'ל', 'ו'].map((p) => normalizeTranslit(p)).filter(Boolean);

function known(word: string, words: ReadonlySet<string>, prefixes: readonly string[]): boolean {
  if (words.has(word)) return true;
  return prefixes.some((p) => word.length > p.length + 1 && word.startsWith(p) && words.has(word.slice(p.length)));
}

/** The words of an answer and how many of them the course knows. `mode` is the script it was typed or heard in. */
export function openTurnWords(answer: string, words: ReadonlySet<string>, mode: 'ar' | 'translit' = 'ar'): { words: number; known: number } {
  const tokens = (mode === 'ar' ? normalizeArabic(answer) : normalizeTranslit(answer)).split(' ').filter(Boolean);
  const prefixes = mode === 'ar' ? AR_PREFIXES : HE_PREFIXES;
  return { words: tokens.length, known: tokens.filter((t) => known(t, words, prefixes)).length };
}

/** True when `answer` passes as an unscripted turn. */
export function openTurnPasses(answer: string, words: ReadonlySet<string>, mode: 'ar' | 'translit' = 'ar'): boolean {
  const n = openTurnWords(answer, words, mode);
  return n.words >= OPEN_MIN_WORDS && n.known >= OPEN_MIN_KNOWN;
}

/** The speech check's result for a transcript of an unscripted turn (no sentence, so no missed words). */
export function scoreOpenTurn(transcript: string, words: ReadonlySet<string>): SpeechResult {
  const n = openTurnWords(transcript, words);
  const pass = n.words >= OPEN_MIN_WORDS && n.known >= OPEN_MIN_KNOWN;
  return { score: n.words === 0 ? 0 : n.known / n.words, verdict: pass ? 'correct' : 'wrong', missedTokens: [] };
}
