import { arabicUnits, normalizeArabic, normalizeArabicCarrier } from './arabic';
import { basOrderVariants, expandBasAnswers as expandBasOnly, type AnswerScript } from './bas-order';
import { withDialectVariants } from './dialect-variants';

/** The bas-order forms of a candidate and the spoken variants the course also accepts for each (`dialectVariants`). */
function expandBasAnswers(text: string, mode: AnswerScript): string[] {
  return withDialectVariants(expandBasOnly(text, mode), mode);
}
import { normalizeTranslit, stripHebrewForTiles, translitUnits } from './translit';
import { compactUnits, diffUnits, levenshtein, typoDistance, type DiffSegment } from './distance';
import { addressNumberSwap, type AddressNumber } from './address-number';

export type Verdict = 'correct' | 'almost' | 'wrong';
export type InputMode = 'ar' | 'translit';

export interface TypedResult {
  verdict: Verdict;
  matched?: string;
  diff?: DiffSegment[];
  /**
   * An "almost" answer that addresses another number than the accepted one (`addressNumberSwap`: وانت for وإنتو): the
   * number the learner wrote. The feedback sheet says so; grading treats it as any "almost".
   */
  addressNumber?: AddressNumber;
}

/** One edit allowed per 6 characters of the normalized candidate (none below 6). */
export function allowedEdits(normalizedCandidate: string): number {
  return Math.floor(Array.from(normalizedCandidate).length / 6);
}

/** Options of `matchTyped` and `scoreSpeech`. */
export interface MatchOptions {
  /**
   * Answers that are NOT accepted although they are close to an accepted one: the other addressee gender's forms
   * (audit ENG-01 / ENG-03). An answer nearer to one of these than to every candidate is `wrong`. A rival equal to a
   * candidate is ignored (that form is accepted).
   */
  rivals?: readonly string[];
  /**
   * Normalized tokens of the words the course teaches (`knownWordTokens`). A word of 3–4 letters may have one typo only
   * when the typed word is not one of these. Absent: no word is known (every such slip is allowed).
   */
  knownWords?: ReadonlySet<string>;
}

/**
 * Edits allowed in a word: one per 5 letters from 5 letters on; one in a word of 3–4 letters, but only when the typed
 * word is not itself a word the course teaches (`known`: كبير for كتير, بدك for بدي, بنت for بيت are other words; شكار
 * for شكرا is a slip); none in a word of 1–2 letters. Two adjacent letters swapped count as one edit (`typoDistance`).
 */
export function allowedWordEdits(word: string, typed?: string, known?: ReadonlySet<string>): number {
  const len = Array.from(word).length;
  if (len >= 5) return Math.floor(len / 5);
  if (len >= 3) return typed !== undefined && known?.has(typed) ? 0 : 1;
  return 0;
}

/** Negation words: never a typo for anything else (dropping or changing one reverses the meaning). */
const NEGATIONS: Record<InputMode, ReadonlySet<string>> = {
  ar: new Set(['ما', 'مش', 'لا', 'مو']),
  translit: new Set(['מא', 'מש', 'לא', 'מו', 'מיש']),
};
const NEGATION_SUFFIX: Record<InputMode, string> = { ar: 'ش', translit: 'ש' };
/** Letters of the verb person prefixes (ب بت بي بن، أ ت ي ن) and of the person, gender and pronoun suffixes. */
const PREFIX_LETTERS: Record<InputMode, ReadonlySet<string>> = {
  ar: new Set(Array.from('بتينا')),
  translit: new Set(Array.from('בתינא')),
};
const SUFFIX_LETTERS: Record<InputMode, ReadonlySet<string>> = {
  ar: new Set(Array.from('يواتكهنم')),
  translit: new Set(Array.from('יואתכהנמ')),
};

const NUN_MIM: Record<InputMode, ReadonlySet<string>> = { ar: new Set(['نم', 'من']), translit: new Set(['נמ', 'מנ']) };

/**
 * Whether typed word `t` differs from candidate word `c` only by a person or gender affix (audit ENG-01): the letters
 * that differ sit in the first two letters and are all person-prefix letters (اروح / تروح, بشتغل / بتشتغل), or at the end
 * and are all suffix letters (بدي / بدك, كنت / كنتي, بتشتغل / بتشتغلي). That changes who is meant, so it is not a typo.
 */
function affixChange(t: string, c: string, mode: InputMode): boolean {
  const ta = Array.from(t);
  const ca = Array.from(c);
  let p = 0;
  while (p < ta.length && p < ca.length && ta[p] === ca[p]) p++;
  let s = 0;
  while (s < ta.length - p && s < ca.length - p && ta[ta.length - 1 - s] === ca[ca.length - 1 - s]) s++;
  const differing = [...ta.slice(p, ta.length - s), ...ca.slice(p, ca.length - s)];
  if (differing.length === 0) return false;
  // Final ن for م (-hon / -hum, -kon / -kum) is the same person in another town's speech, not another person.
  if (s === 0 && differing.length === 2 && ta.length === ca.length && NUN_MIM[mode].has(differing.join(''))) return false;
  const all = (set: ReadonlySet<string>) => differing.every((ch) => set.has(ch));
  return (p <= 1 && all(PREFIX_LETTERS[mode])) || (s === 0 && all(SUFFIX_LETTERS[mode]));
}

/**
 * Spellings of one sound, a slip in any word however short: ث ذ ظ for the dialect's ت د ض (docs/04 §2: كثير for
 * كتير), أ or ء for its glottal ق (هلأ for هلّق), and a transliterated word's final ה for א (-a: מה for מַא).
 */
const soundKey: Record<InputMode, (w: string) => string> = {
  ar: (w) => w.replace(/ث/g, 'ت').replace(/ذ/g, 'د').replace(/ظ/g, 'ض').replace(/[قء]/g, 'ا'),
  translit: (w) => w.replace(/ה$/, 'א'),
};

/** Whether typed word `t` is an acceptable typo of candidate word `c` (both normalized, not equal). */
function wordTypo(t: string, c: string, mode: InputMode, known?: ReadonlySet<string>): boolean {
  if (soundKey[mode](t) === soundKey[mode](c)) return true;
  if (NEGATIONS[mode].has(t) || NEGATIONS[mode].has(c)) return false;
  // The ش of the negation (ما بحكيش، بحكيش; `dialectVariants`) is never a typo either: بحب for بحبش drops it.
  if (t.endsWith(NEGATION_SUFFIX[mode]) !== c.endsWith(NEGATION_SUFFIX[mode])) return false;
  if (typoDistance(t, c) > allowedWordEdits(c, t, known)) return false;
  return !affixChange(t, c, mode);
}

/**
 * Whether normalized typed text `t` is "almost" normalized candidate `c` (audit ENG-01), and if so whether a word of it
 * addresses the other number (`addressNumber`). The old whole-text allowance (`allowedEdits`, at least 1) caps the
 * typos, and on top of it the answer must
 *  - have the candidate's words: the same number (a word left out or added is never a typo) or the same letters with
 *    only the spacing different (مابحب for ما بحب);
 *  - match word by word, each word within its own allowance (`allowedWordEdits`), with no negation word changed and no
 *    person or gender affix changed (`affixChange`). A word that is the candidate's second-person form for the other
 *    number (`addressNumberSwap`: وانت for وإنتو) is not a typo but is allowed, outside the typo allowance.
 */
function typoOf(t: string, c: string, mode: InputMode, known?: ReadonlySet<string>): { addressNumber?: AddressNumber } | undefined {
  const tw = t.split(' ');
  const cw = c.split(' ');
  if (tw.length !== cw.length) {
    if (typoDistance(t, c) > Math.max(1, allowedEdits(c))) return undefined;
    return t.replace(/ /g, '') === c.replace(/ /g, '') ? {} : undefined;
  }
  let addressNumber: AddressNumber | undefined;
  const fixed = tw.map((w, i) => {
    const n = w === cw[i] ? undefined : addressNumberSwap(w, cw[i]!, mode);
    if (!n) return w;
    addressNumber = n;
    return cw[i]!;
  });
  const rest = fixed.join(' ');
  const found = addressNumber ? { addressNumber } : {};
  if (rest === c) return found;
  if (typoDistance(rest, c) > Math.max(1, allowedEdits(c))) return undefined;
  return fixed.every((w, i) => w === cw[i] || wordTypo(w, cw[i]!, mode, known)) ? found : undefined;
}

export function matchTyped(input: string, candidates: string[], mode: InputMode, opts: MatchOptions = {}): TypedResult {
  // Arabic is compared twice: ء-folded (ؤ ئ -> ء) and carrier-folded (ؤ -> و, ئ -> ي), so a hamza left out of the
  // spelling (سوال for سؤال) is accepted; the smaller distance counts.
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  const typedForms = norms.map((n) => n(input));
  let best: { candidate: string; distance: number; addressNumber?: AddressNumber } | undefined;
  const expanded = candidates.flatMap((c) => expandBasAnswers(c, mode));
  for (const candidate of expanded) {
    let distance = Infinity;
    let addressNumber: AddressNumber | undefined;
    norms.forEach((n, k) => {
      const c = n(candidate);
      const t = typedForms[k]!;
      if (t === c) distance = 0;
      else {
        const typo = typoOf(t, c, mode, opts.knownWords);
        const d = typo ? typoDistance(t, c) : Infinity;
        if (typo && d < distance) {
          distance = d;
          addressNumber = typo.addressNumber;
        }
      }
    });
    if (distance === 0) return { verdict: 'correct', matched: candidate };
    // A plain typo is nearer than a change of number at the same distance.
    const rank = (d: number, a: AddressNumber | undefined) => d + (a ? 0.5 : 0);
    if (distance < Infinity && (!best || rank(distance, addressNumber) < rank(best.distance, best.addressNumber))) {
      best = { candidate, distance, ...(addressNumber ? { addressNumber } : {}) };
    }
  }
  if (best && !nearerRival(typedForms, norms, best.distance, candidates, opts.rivals ?? [], mode)) {
    const units = mode === 'ar' ? arabicUnits : translitUnits;
    return {
      verdict: 'almost',
      matched: best.candidate,
      diff: diffUnits(compactUnits(units(input)), compactUnits(units(best.candidate))),
      ...(best.addressNumber ? { addressNumber: best.addressNumber } : {}),
    };
  }
  const first = candidates[0];
  return first === undefined ? { verdict: 'wrong' } : { verdict: 'wrong', matched: first };
}

/**
 * Where a WRONG typed answer differs from the accepted answer nearest to it, for the feedback sheet to mark (Ben,
 * 2026-10-26: since the narrower "almost" of 1.9.81 a wrong answer showed only the right one). The same unit diff as an
 * "almost" answer; undefined when even the nearest answer is too far for a diff to mean anything (more than half its
 * letters to change). Display only: grading never reads it.
 */
export function nearestDiff(input: string, candidates: string[], mode: InputMode): DiffSegment[] | undefined {
  const nearest = nearestCandidate(input, candidates, mode);
  if (nearest === undefined) return undefined;
  const units = mode === 'ar' ? arabicUnits : translitUnits;
  return diffUnits(compactUnits(units(input)), compactUnits(units(nearest)));
}

/**
 * The accepted answer (a candidate or one of its بس orders) nearest to a typed answer that is not equal to it, or
 * undefined when even the nearest one is too far for a comparison to mean anything (more than half its letters to change).
 */
export function nearestCandidate(input: string, candidates: string[], mode: InputMode): string | undefined {
  const norms = mode === 'ar' ? [normalizeArabic, normalizeArabicCarrier] : [normalizeTranslit];
  let best: { candidate: string; distance: number; length: number } | undefined;
  for (const candidate of candidates.flatMap((c) => expandBasAnswers(c, mode))) {
    for (const n of norms) {
      const c = n(candidate);
      const distance = typoDistance(n(input), c);
      if (!best || distance < best.distance) best = { candidate, distance, length: Array.from(c).length };
    }
  }
  if (!best || best.distance === 0 || best.distance > Math.ceil(best.length / 2)) return undefined;
  return best.candidate;
}

/** Whether the typed text is at most as far from a rival (that is not itself a candidate) as `distance`. */
function nearerRival(
  typedForms: readonly string[],
  norms: readonly ((s: string) => string)[],
  distance: number,
  candidates: readonly string[],
  rivals: readonly string[],
  mode: InputMode,
): boolean {
  if (rivals.length === 0) return false;
  const accepted = new Set(candidates.flatMap((c) => expandBasAnswers(c, mode)).flatMap((c) => norms.map((n) => n(c))));
  return rivals
    .flatMap((r) => expandBasAnswers(r, mode))
    .some((r) => norms.some((n, k) => !accepted.has(n(r)) && typoDistance(typedForms[k]!, n(r)) <= distance));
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

/**
 * The dialect's ق is a glottal stop, which transcripts spell أ (ألت, هلأ): ق ء ؤ ئ أ إ all fold to ا, and آ to اا, before
 * `normalizeArabic` (which would fold أ to ا first and keep ق apart); ك stays itself. The other phonetic classes as in
 * `phoneticFold`.
 * Speech is scored under both folds and the better one counts (audit ENG-08: آل for قال).
 */
export function glottalFold(s: string): string {
  const glottal = s.replace(/آ/g, 'اا').replace(/[قءؤئأإ]/g, 'ا');
  return Array.from(normalizeArabic(glottal))
    .map((c) => PHONETIC_CLASSES[c] ?? c)
    .join('');
}

/**
 * Sounds a Hebrew speaker merges, so the recognizer writes the plain letter for them: ع as א (ا), ط as ת, ص as ס (then
 * ت like س), غ as the Hebrew ר, خ as the Hebrew ח (then ه like ح); and the pronoun ending -o, which transcripts spell
 * either ـه or ـو (اسمه / اسمو, حقه / حقو). Applied on top of `glottalFold`, as a third fold: a looser fold only adds
 * passes, and negation words and person or gender affixes are not touched.
 */
export function accentFold(s: string): string {
  const accent = s.replace(/ع/g, 'ا').replace(/ط/g, 'ت').replace(/ص/g, 'س').replace(/غ/g, 'ر').replace(/خ/g, 'ح');
  return glottalFold(accent).replace(/(\S{2,})ه(?=\s|$)/g, '$1و');
}

/**
 * A word-final ـه / ـة after the stem is often the vowel -a, which transcripts spell either way (لسه / لسّا, Ben's report
 * 2026-12-02): folded to ا before `glottalFold` (which would make a final ح an ه too). A fourth fold, like `accentFold`.
 */
export function finalAFold(s: string): string {
  return glottalFold(normalizeArabic(s).replace(/(\S{2,})ه(?=\s|$)/g, '$1ا'));
}

const SPEECH_FOLDS = [phoneticFold, glottalFold, accentFold, finalAFold] as const;

function tokensOf(folded: string): string[] {
  return folded === '' ? [] : folded.split(' ');
}

/** Tokens match when equal, or within 1 edit per 4 characters (STT is noisy). */
function tokensMatch(a: string, b: string): boolean {
  return levenshtein(a, b) <= Math.floor(Array.from(b).length / 4);
}

interface Alignment {
  matched: number;
  missed: number[];
}

/** Longest run of tokens on one side that may be heard as one token on the other (شو اسمك as شواسمك). */
const MAX_JOIN = 3;

/**
 * Tokens written together match a token of the other side with at most one edit, a doubled letter counting once
 * (انشالله for إن شاء الله): never the longer allowance of the joined length, which would let a short word go missing
 * (بوجعني for ما بوجعني).
 */
function joinMatch(a: string, b: string): boolean {
  const squeeze = (w: string) => w.replace(/(.)\1+/gu, '$1');
  const sb = squeeze(b);
  return levenshtein(squeeze(a), sb) <= Math.min(1, Math.floor(Array.from(sb).length / 4));
}

/**
 * Order-preserving alignment (fuzzy LCS) of expected tokens against heard tokens. Recognizers often put the word
 * boundaries elsewhere (مابعرف for ما بعرف, الحمدلله for الحمد لله, انشالله for إن شاء الله, or one word split in two), so
 * a heard token may also match 2–3 expected tokens written together, and 2–3 heard tokens written together may match one
 * expected token. Every expected token matched that way counts as heard.
 */
function align(expected: string[], heard: string[]): Alignment {
  const n = expected.length;
  const m = heard.length;
  const joined = (toks: string[], from: number, k: number) => (from + k <= toks.length ? toks.slice(from, from + k).join('') : undefined);
  /** Moves from (i, j): [expected used, heard used], matching moves first (the backtrack prefers them). */
  const moves = (i: number, j: number): [number, number][] => {
    const out: [number, number][] = [];
    if (i < n && j < m && tokensMatch(heard[j]!, expected[i]!)) out.push([1, 1]);
    for (let k = 2; k <= MAX_JOIN; k++) {
      const e = joined(expected, i, k);
      if (e !== undefined && j < m && joinMatch(heard[j]!, e)) out.push([k, 1]);
      const h = joined(heard, j, k);
      if (h !== undefined && i < n && joinMatch(h, expected[i]!)) out.push([1, k]);
    }
    return out;
  };
  const t = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      let best = Math.max(t[i + 1]![j]!, j < m ? t[i]![j + 1]! : 0);
      for (const [di, dj] of moves(i, j)) best = Math.max(best, di + t[i + di]![j + dj]!);
      t[i]![j] = best;
    }
  }
  const missed: number[] = [];
  let i = 0;
  let j = 0;
  while (i < n) {
    const move = moves(i, j).find(([di, dj]) => t[i]![j] === di + t[i + di]![j + dj]!);
    if (move) {
      i += move[0];
      j += move[1];
    } else if (j < m && t[i]![j] === t[i]![j + 1]) {
      j++;
    } else {
      missed.push(i);
      i++;
    }
  }
  return { matched: n - missed.length, missed };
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
  /** The rival (`MatchOptions.rivals`) the transcript matched better than every candidate: the verdict is `wrong`. */
  rival?: string;
}

/** How well a transcript fits one text, under the better of the two folds: share of its tokens heard, then distance. */
interface Fit {
  score: number;
  /** Edit distance between the folded transcript and the folded text (ties between equal scores). */
  distance: number;
  /** Folded tokens of the text and the indices of the ones not heard. */
  tokens: string[];
  missed: number[];
}

function fitOf(transcript: string, text: string): Fit | undefined {
  let best: Fit | undefined;
  for (const fold of SPEECH_FOLDS) {
    const exp = tokensOf(fold(text));
    if (exp.length === 0) return undefined;
    const heardFolded = fold(transcript);
    const { matched, missed } = align(exp, tokensOf(heardFolded));
    const fit = { score: matched / exp.length, distance: levenshtein(heardFolded, exp.join(' ')), tokens: exp, missed };
    if (!best || better(fit, best)) best = fit;
  }
  return best;
}

const better = (a: Fit, b: Fit) => a.score > b.score || (a.score === b.score && a.distance < b.distance);

export function scoreSpeech(transcript: string, expected: string[], opts: MatchOptions = {}): SpeechResult {
  let best: SpeechResult = { score: 0, verdict: 'wrong', missedTokens: [] };
  let bestFit: Fit | undefined;
  const candidates = withDialectVariants(expected.flatMap((c) => basOrderVariants(c, 'ar')), 'ar', { speech: true });
  for (const candidate of candidates) {
    const fit = fitOf(transcript, candidate);
    if (!fit) continue;
    if (!bestFit || fit.score > bestFit.score) {
      const originals = normalizeArabic(candidate).split(' ');
      best = {
        score: fit.score,
        verdict: verdictForScore(fit.score),
        missedTokens: fit.missed.map((i) => originals[i] ?? ''),
        expectedText: normalizeArabic(candidate),
        missedIndices: fit.missed,
      };
    }
    if (!bestFit || better(fit, bestFit)) bestFit = fit;
  }
  if (!bestFit || best.verdict === 'wrong' || !opts.rivals?.length) return best;
  // Audit ENG-03: the other gender's form (تعال for تعالي) passes the token tolerance; when the transcript fits a rival
  // strictly better than every accepted text, it is wrong, and the words that differ from the rival are the missed ones.
  const accepted = new Set(candidates.map(phoneticFold));
  for (const rival of opts.rivals.flatMap((r) => basOrderVariants(r, 'ar'))) {
    if (accepted.has(phoneticFold(rival))) continue;
    const fit = fitOf(transcript, rival);
    if (!fit || !better(fit, bestFit)) continue;
    const originals = (best.expectedText ?? '').split(' ');
    const heard = new Set(SPEECH_FOLDS.flatMap((fold) => tokensOf(fold(transcript))));
    const target = tokensOf(phoneticFold(best.expectedText ?? ''));
    const missed = target.flatMap((tok, i) => (heard.has(tok) ? [] : [i]));
    return { ...best, verdict: 'wrong', missedTokens: missed.map((i) => originals[i] ?? ''), missedIndices: missed, rival };
  }
  return best;
}

function verdictForScore(score: number): Verdict {
  if (score >= 0.8) return 'correct';
  if (score >= 0.5) return 'almost';
  return 'wrong';
}
