/**
 * A word-by-word comparison of a typed answer with the accepted answer nearest to it, for the feedback sheet (Ben,
 * 2026-11-02: "missing: و" under a whole sentence did not say which word was wrong; the و was the end of وإنتو). Each
 * typed word is shown as the learner wrote it and each answer word as the course writes it, so the sheet can mark whole
 * words and say "X instead of Y". Display only: grading never reads it.
 */
import { normalizeArabic, normalizeArabicCarrier } from './arabic';
import { addressNumberSwap, type AddressNumber } from './address-number';
import { normalizeTranslit } from './translit';
import type { InputMode } from './match';

export type WordDiff =
  | { type: 'same'; typed: string; expected: string }
  /** A typed word in place of an answer word. `addressNumber`: the typed word is the other number's "you" form. */
  | { type: 'changed'; typed: string; expected: string; addressNumber?: AddressNumber }
  /** An answer word the learner left out. */
  | { type: 'missing'; expected: string }
  /** A typed word the answer does not have. */
  | { type: 'extra'; typed: string };

interface Word {
  /** As written (with its punctuation). */
  raw: string;
  /** Normalized keys (two for Arabic: hamza folded to ء and to its carrier). */
  keys: string[];
}

function words(s: string, mode: InputMode): Word[] {
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  return s
    .trim()
    .split(/\s+/)
    .map((raw) => ({ raw, keys: norms.map((n) => n(raw)) }))
    // A token that is only punctuation (a lone ، or -) is not a word.
    .filter((w) => w.keys[0] !== '');
}

/**
 * Aligns the typed words with the answer's words (fewest edits; a changed word costs 1, as does a missing or an extra
 * one) and lists the result in the answer's order. Two words are the same when their normalized forms are equal.
 * Undefined when either side has no words.
 */
export function wordDiff(input: string, answer: string, mode: InputMode): WordDiff[] | undefined {
  const t = words(input, mode);
  const a = words(answer, mode);
  if (t.length === 0 || a.length === 0) return undefined;
  const same = (i: number, j: number) => t[i]!.keys.some((k, x) => k === a[j]!.keys[x]);
  const n = t.length;
  const m = a.length;
  // d[i][j]: edits from t[i..] to a[j..].
  const d = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n || j === m) d[i]![j] = n - i + (m - j);
      else d[i]![j] = Math.min(d[i + 1]![j]! + 1, d[i]![j + 1]! + 1, d[i + 1]![j + 1]! + (same(i, j) ? 0 : 1));
    }
  }
  const out: WordDiff[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && same(i, j) && d[i]![j] === d[i + 1]![j + 1]) {
      out.push({ type: 'same', typed: t[i]!.raw, expected: a[j]!.raw });
      i++;
      j++;
    } else if (i < n && j < m && d[i]![j] === d[i + 1]![j + 1]! + 1) {
      const number = addressNumberSwap(t[i]!.keys[0]!, a[j]!.keys[0]!, mode);
      out.push({ type: 'changed', typed: t[i]!.raw, expected: a[j]!.raw, ...(number ? { addressNumber: number } : {}) });
      i++;
      j++;
    } else if (j < m && (i === n || d[i]![j] === d[i]![j + 1]! + 1)) {
      out.push({ type: 'missing', expected: a[j]!.raw });
      j++;
    } else {
      out.push({ type: 'extra', typed: t[i]!.raw });
      i++;
    }
  }
  return out;
}
