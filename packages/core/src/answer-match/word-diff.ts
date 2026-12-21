/**
 * A word-by-word comparison of a typed answer with the accepted answer nearest to it, for the feedback sheet (Ben,
 * 2026-11-02: "missing: و" under a whole sentence did not say which word was wrong; the و was the end of وإنتو). Each
 * typed word is shown as the learner wrote it and each answer word as the course writes it, so the sheet can mark whole
 * words and say "X instead of Y". Display only: grading never reads it.
 */
import { arabicUnits, normalizeArabic, normalizeArabicCarrier } from './arabic';
import { addressNumberSwap, type AddressNumber } from './address-number';
import { compactUnits, diffUnits, levenshtein } from './distance';
import { normalizeTranslit, translitUnits } from './translit';
import type { InputMode } from './match';

/** A run of one word's letters (`WordLetters`), marked when it is where the two spellings differ. */
export interface LetterRun {
  text: string;
  changed: boolean;
}

/**
 * Where a changed word differs from the other spelling, letter by letter (learner report 2026-12-20: بوخعني for بوجعني,
 * struck whole, hid the one wrong letter). `typed` is the learner's word, a letter the answer does not have there marked;
 * `expected` is the answer's word, a letter the learner did not type marked. Spelling the normalization ignores (tashkeel,
 * the hamza's seat, niqqud) is never marked.
 */
export interface WordLetters {
  typed: LetterRun[];
  expected: LetterRun[];
}

export type WordDiff =
  | { type: 'same'; typed: string; expected: string }
  /**
   * A typed word in place of an answer word. `addressNumber`: the typed word is the other number's "you" form.
   * `letters`: the letters that differ, when the two spellings are near (`LETTER_EDITS_MAX`); else the words differ whole.
   */
  | { type: 'changed'; typed: string; expected: string; addressNumber?: AddressNumber; letters?: WordLetters }
  /** An answer word the learner left out. */
  | { type: 'missing'; expected: string }
  /** A typed word the answer does not have. */
  | { type: 'extra'; typed: string }
  /** Two typed words (`typed`, joined by a space) with the letters of one answer word: اربع مية for أربعمية. */
  | { type: 'split'; typed: string; expected: string }
  /** One typed word with the letters of two answer words (`expected`, joined by a space): مابحب for ما بحب. */
  | { type: 'joined'; typed: string; expected: string };

interface Word {
  /** As written (with its punctuation). */
  raw: string;
  /** Normalized keys (two for Arabic: hamza folded to ء and to its carrier). */
  keys: string[];
  /** `keys` with ة and ى read as ه and ي wherever they are, so two words glued together compare with one. */
  glued: string[];
}

function words(s: string, mode: InputMode): Word[] {
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  return s
    .trim()
    .split(/\s+/)
    .map((raw) => {
      const keys = norms.map((n) => n(raw));
      return { raw, keys, glued: keys.map((k) => k.replace(/ة/g, 'ه').replace(/ى/g, 'ي')) };
    })
    // A token that is only punctuation (a lone ، or -) is not a word.
    .filter((w) => w.keys[0] !== '');
}

/**
 * Letter edits up to which a changed word's letters are marked (and only while they are fewer than half the answer word's
 * letters): beyond that the learner wrote another word, and the whole word is marked.
 */
export const LETTER_EDITS_MAX = 2;

/** `WordLetters` of a typed word against the answer word it replaces, or undefined when they are not near. */
function wordLetters(typed: string, expected: string, mode: InputMode): WordLetters | undefined {
  const units = mode === 'ar' ? arabicUnits : translitUnits;
  const t = compactUnits(units(typed));
  const e = compactUnits(units(expected));
  const edits = levenshtein(
    t.map((u) => u.key),
    e.map((u) => u.key),
  );
  if (edits === 0 || edits > LETTER_EDITS_MAX || edits * 2 >= e.length) return undefined;
  const out: WordLetters = { typed: [], expected: [] };
  const push = (runs: LetterRun[], text: string, changed: boolean) => {
    const last = runs[runs.length - 1];
    if (last && last.changed === changed) last.text += text;
    else runs.push({ text, changed });
  };
  for (const s of diffUnits(t, e)) {
    if (s.type === 'same') {
      push(out.typed, s.typed ?? s.text, false);
      push(out.expected, s.text, false);
    } else if (s.type === 'removed') push(out.typed, s.text, true);
    else push(out.expected, s.text, true);
  }
  return out;
}

/**
 * Aligns the typed words with the answer's words (fewest edits; a changed word costs 1, as does a missing or an extra
 * one, or a word split in two or two words run together) and lists the result in the answer's order. Two words are the
 * same when their normalized forms are equal. Undefined when either side has no words.
 */
export function wordDiff(input: string, answer: string, mode: InputMode): WordDiff[] | undefined {
  const t = words(input, mode);
  const a = words(answer, mode);
  if (t.length === 0 || a.length === 0) return undefined;
  const n = t.length;
  const m = a.length;
  const same = (i: number, j: number) => t[i]!.keys.some((k, x) => k === a[j]!.keys[x]);
  // Typed words i and i+1 spell answer word j (a space too many), or typed word i spells answer words j and j+1 (one too few).
  const split = (i: number, j: number) => i + 1 < n && t[i]!.glued.some((k, x) => k + t[i + 1]!.glued[x] === a[j]!.glued[x]);
  const joined = (i: number, j: number) => j + 1 < m && t[i]!.glued.some((k, x) => k === a[j]!.glued[x]! + a[j + 1]!.glued[x]);
  // d[i][j]: edits from t[i..] to a[j..].
  const d = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      if (i === n || j === m) {
        d[i]![j] = n - i + (m - j);
        continue;
      }
      let v = Math.min(d[i + 1]![j]! + 1, d[i]![j + 1]! + 1, d[i + 1]![j + 1]! + (same(i, j) ? 0 : 1));
      if (split(i, j)) v = Math.min(v, d[i + 2]![j + 1]! + 1);
      if (joined(i, j)) v = Math.min(v, d[i + 1]![j + 2]! + 1);
      d[i]![j] = v;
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
    } else if (i < n && j < m && split(i, j) && d[i]![j] === d[i + 2]![j + 1]! + 1) {
      out.push({ type: 'split', typed: `${t[i]!.raw} ${t[i + 1]!.raw}`, expected: a[j]!.raw });
      i += 2;
      j++;
    } else if (i < n && j < m && joined(i, j) && d[i]![j] === d[i + 1]![j + 2]! + 1) {
      out.push({ type: 'joined', typed: t[i]!.raw, expected: `${a[j]!.raw} ${a[j + 1]!.raw}` });
      i++;
      j += 2;
    } else if (i < n && j < m && d[i]![j] === d[i + 1]![j + 1]! + 1) {
      const number = addressNumberSwap(t[i]!.keys[0]!, a[j]!.keys[0]!, mode);
      const letters = wordLetters(t[i]!.raw, a[j]!.raw, mode);
      out.push({
        type: 'changed',
        typed: t[i]!.raw,
        expected: a[j]!.raw,
        ...(number ? { addressNumber: number } : {}),
        ...(letters ? { letters } : {}),
      });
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
