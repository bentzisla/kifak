import { arabicUnits, normalizeArabic, normalizeArabicCarrier } from './arabic';
import { basOrderVariants, expandBasAnswers } from './bas-order';
import { normalizeTranslit, stripHebrewForTiles, translitUnits } from './translit';
import { compactUnits, diffUnits, levenshtein, type DiffSegment } from './distance';

export type Verdict = 'correct' | 'almost' | 'wrong';
export type InputMode = 'ar' | 'translit';

export interface TypedResult {
  verdict: Verdict;
  matched?: string;
  diff?: DiffSegment[];
}

/** One edit allowed per 6 characters of the normalized candidate (none below 6). */
export function allowedEdits(normalizedCandidate: string): number {
  return Math.floor(Array.from(normalizedCandidate).length / 6);
}

export function matchTyped(input: string, candidates: string[], mode: InputMode): TypedResult {
  // Arabic is compared twice: ء-folded (ؤ ئ -> ء) and carrier-folded (ؤ -> و, ئ -> ي), so a hamza left out of the
  // spelling (سوال for سؤال) is accepted; the smaller distance counts.
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  const typedForms = norms.map((n) => n(input));
  let best: { candidate: string; distance: number; allowed: number } | undefined;
  const expanded = candidates.flatMap((c) => expandBasAnswers(c, mode));
  for (const candidate of expanded) {
    let distance = Infinity;
    let allowed = 0;
    norms.forEach((n, k) => {
      const c = n(candidate);
      const d = levenshtein(typedForms[k]!, c);
      if (d < distance) {
        distance = d;
        allowed = allowedEdits(c);
      }
    });
    if (distance === 0) return { verdict: 'correct', matched: candidate };
    if (distance <= allowed && (!best || distance < best.distance)) {
      best = { candidate, distance, allowed };
    }
  }
  if (best) {
    const units = mode === 'ar' ? arabicUnits : translitUnits;
    return {
      verdict: 'almost',
      matched: best.candidate,
      diff: diffUnits(compactUnits(units(input)), compactUnits(units(best.candidate))),
    };
  }
  const first = candidates[0];
  return first === undefined ? { verdict: 'wrong' } : { verdict: 'wrong', matched: first };
}

// ---- Word blame of a wrong typed answer (ADR 0008 §1, decision D2) ----

export interface WordBlame {
  /** The nearest candidate's normalized words (`normalizeArabic` / `normalizeTranslit`), joined by one space. */
  text: string;
  /** Indices into `text.split(' ')` of the words the answer clearly got wrong (typed differently, or left out). */
  indices: number[];
}

/**
 * Which words of the nearest accepted answer a WRONG typed answer got wrong, or undefined when that is not clear.
 * Conservative on purpose (decision D2): the answer is aligned word by word with every candidate (a word matches when it
 * is equal, or within the typo tolerance of `allowedEdits`, under either Arabic normalization). The nearest candidate
 * (fewest word edits) must
 *  - have at least 3 words, and differ from the answer in fewer than half of them (extra typed words count as edits);
 *  - be the only nearest one, or every nearest candidate must blame the same words;
 *  - blame at least one word. A word is blamed only when NO alignment with the fewest edits matches it, so word order
 *    or a repeated word never puts the blame on a word the learner may have typed right.
 */
export function blameTypedWords(input: string, candidates: readonly string[], mode: InputMode): WordBlame | undefined {
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  const split = (s: string) => (s === '' ? [] : s.split(' '));
  const typed = norms.map((n) => split(n(input)));
  if (typed[0]!.length === 0) return undefined;
  let bestCost = Infinity;
  const nearest = new Map<string, WordBlame>();
  for (const candidate of new Set(candidates.flatMap((c) => expandBasAnswers(c, mode)))) {
    const cand = norms.map((n) => split(n(candidate)));
    const text = cand[0]!.join(' ');
    if (cand[0]!.length === 0 || nearest.has(text)) continue;
    const same = (i: number, j: number) => norms.some((_, k) => {
      const c = cand[k]![j]!;
      return levenshtein(typed[k]![i]!, c) <= allowedEdits(c);
    });
    const { cost, blamed } = alignWords(typed[0]!.length, cand[0]!.length, same);
    if (cost > bestCost) continue;
    if (cost < bestCost) {
      bestCost = cost;
      nearest.clear();
    }
    nearest.set(text, { text, indices: blamed });
  }
  const found = [...nearest.values()];
  const first = found[0];
  if (!first) return undefined;
  const words = first.text.split(' ');
  if (words.length < 3 || bestCost * 2 >= words.length || first.indices.length === 0) return undefined;
  const key = (b: WordBlame) => {
    const w = b.text.split(' ');
    return b.indices.map((i) => w[i]).sort().join(' ');
  };
  return found.every((b) => key(b) === key(first)) ? first : undefined;
}

/**
 * Word-level edit alignment of `n` typed words against `m` candidate words (`same(i, j)`: typed word i matches candidate
 * word j). `cost` = fewest edits (a mismatched pair, a missing or an extra word, 1 each); `blamed` = the candidate words
 * that no alignment of that cost matches.
 */
function alignWords(n: number, m: number, same: (i: number, j: number) => boolean): { cost: number; blamed: number[] } {
  const grid = () => Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const eq = Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => same(i, j)));
  // f[i][j]: cost of typed[0..i) against cand[0..j); b[i][j]: cost of typed[i..n) against cand[j..m).
  const f = grid();
  const b = grid();
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (i === 0 || j === 0) f[i]![j] = i + j;
      else f[i]![j] = Math.min(f[i - 1]![j]! + 1, f[i]![j - 1]! + 1, f[i - 1]![j - 1]! + (eq[i - 1]![j - 1] ? 0 : 1));
    }
  }
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n || j === m) b[i]![j] = n - i + (m - j);
      else b[i]![j] = Math.min(b[i + 1]![j]! + 1, b[i]![j + 1]! + 1, b[i + 1]![j + 1]! + (eq[i]![j] ? 0 : 1));
    }
  }
  const cost = f[n]![m]!;
  const blamed: number[] = [];
  for (let j = 0; j < m; j++) {
    let matched = false;
    for (let i = 0; i < n && !matched; i++) matched = eq[i]![j]! && f[i]![j]! + b[i + 1]![j + 1]! === cost;
    if (!matched) blamed.push(j);
  }
  return { cost, blamed };
}

export function matchTiles(selected: string[], answerAr: string): 'correct' | 'wrong' {
  const got = normalizeArabic(selected.join(' '));
  return basOrderVariants(answerAr, 'ar').some((v) => normalizeArabic(v) === got) ? 'correct' : 'wrong';
}

export function matchHeTiles(selected: string[], answerHe: string): 'correct' | 'wrong' {
  const got = stripHebrewForTiles(selected.join(' '));
  return basOrderVariants(answerHe, 'translit').some((v) => stripHebrewForTiles(v) === got)
    ? 'correct'
    : 'wrong';
}

// ---- Speech scoring (docs/02 §5) ----

const PHONETIC_CLASSES: Record<string, string> = {
  'ق': 'ك', // ق -> ك
  'ء': 'ك', // ء -> ك
  'ث': 'ت', // ث -> ت
  'س': 'ت', // س -> ت
  'ذ': 'د', // ذ -> د
  'ز': 'د', // ز -> د
  'ظ': 'د', // ظ -> د
  'ض': 'د', // ض -> د
  'ح': 'ه', // ح -> ه
};

export function phoneticFold(s: string): string {
  return Array.from(normalizeArabic(s))
    .map((c) => PHONETIC_CLASSES[c] ?? c)
    .join('');
}

function tokens(s: string): string[] {
  const f = phoneticFold(s);
  return f === '' ? [] : f.split(' ');
}

/** Tokens match when equal, or within 1 edit per 4 characters (STT is noisy). */
function tokensMatch(a: string, b: string): boolean {
  return levenshtein(a, b) <= Math.floor(Array.from(b).length / 4);
}

interface Alignment {
  matched: number;
  missed: number[];
}

/** Order-preserving alignment (fuzzy LCS) of expected tokens against heard tokens. */
function align(expected: string[], heard: string[]): Alignment {
  const t = Array.from({ length: expected.length + 1 }, () =>
    new Array<number>(heard.length + 1).fill(0),
  );
  for (let i = expected.length - 1; i >= 0; i--) {
    for (let j = heard.length - 1; j >= 0; j--) {
      t[i]![j] = tokensMatch(heard[j]!, expected[i]!)
        ? t[i + 1]![j + 1]! + 1
        : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  const missed: number[] = [];
  let i = 0;
  let j = 0;
  while (i < expected.length) {
    if (j < heard.length && tokensMatch(heard[j]!, expected[i]!) && t[i]![j] === t[i + 1]![j + 1]! + 1) {
      i++;
      j++;
    } else if (j < heard.length && t[i]![j] === t[i]![j + 1]) {
      j++;
    } else {
      missed.push(i);
      i++;
    }
  }
  return { matched: expected.length - missed.length, missed };
}

export interface SpeechResult {
  score: number;
  verdict: Verdict;
  missedTokens: string[];
  /**
   * The candidate the transcript was scored against (normalized, tokens joined by one space) and the indices into its
   * tokens that were not heard. `missedTokens` is those tokens' text. Lets a caller blame the words of a lexicon item.
   */
  expectedText?: string;
  missedIndices?: number[];
}

export function scoreSpeech(transcript: string, expected: string[]): SpeechResult {
  const heard = tokens(transcript);
  let best: SpeechResult = { score: 0, verdict: 'wrong', missedTokens: [] };
  let found = false;
  for (const candidate of expected.flatMap((c) => basOrderVariants(c, 'ar'))) {
    const exp = normalizeArabic(candidate);
    const expTokens = tokens(candidate);
    if (expTokens.length === 0) continue;
    const { matched, missed } = align(expTokens, heard);
    const score = matched / expTokens.length;
    if (!found || score > best.score) {
      const originals = exp.split(' ');
      best = { score, verdict: verdictForScore(score), missedTokens: missed.map((i) => originals[i] ?? ''), expectedText: exp, missedIndices: missed };
      found = true;
    }
  }
  return best;
}

function verdictForScore(score: number): Verdict {
  if (score >= 0.8) return 'correct';
  if (score >= 0.5) return 'almost';
  return 'wrong';
}
