import type { ArText, Exercise, Gender, ItemId, LexiconItem } from '@app/content-schema';
import type { DiffSegment } from '../answer-match';
import { shaddaDistance } from '../answer-match/arabic';
import { arabicShaddaTokens, arabicTokenSpans, arabicTokens, lexiconItemForms } from '../text/word-gloss';
import {
  answerAlternatives,
  narrowToAlternative,
  resolveGender,
  testedItems,
  type AnswerContext,
  type CheckResult,
  type TestedItemsOptions,
} from './answers';

/**
 * Constituent credit (ADR 0008 §1, BUG-03): the lexicon items that occur INSIDE the Arabic of a graded exercise.
 *
 * `testedItems` only matches an item when the whole text equals it, so a word met inside sentences (`w.ya`, `w.inta`,
 * `c.ma_biddi`...) never got a grade and so never an FSRS card. Here the exercise's Arabic is tokenized (the same
 * tokenizer as tap-to-gloss: `arabicTokenSpans`) and matched against the lexicon:
 *  - a `word` matches when its tokens occur contiguously (almost always one token);
 *  - a `chunk` or `frame` matches only when it has at least `MIN_FIXED_TOKENS` fixed tokens, contiguous (a frame's
 *    `___` is a wildcard of one or more tokens). A single fixed token ("أنا ___") would match every sentence with
 *    that word, so such an item is credited only by the whole-text match, and the word itself gets the token credit;
 *  - `grammar` items are never matched;
 *  - an item the caller's `introducedBefore` rejects is never credited;
 *  - of items matching the same tokens, only the ones closest to the text's shaddas (عليّ is `c.3alayy`, not `w.3ala`;
 *    see `closestByShadda` in answers.ts).
 *
 * Outcome of one exercise (`constituentCredit`): correct = the constituents are good; almost = hard; wrong = the
 * constituents the answer blames are wrong (again) and the rest hard. A wrong answer blames words through the words a
 * transcript missed (`CheckResult.missed`, spoken `say_he_to_ar`) or, for a typed answer, through its word diff against the
 * nearest accepted answer when that diff is clear (`CheckResult.blamed`, decision D2). With no blame nobody can be blamed,
 * so all are hard, not again.
 */

/** A chunk or frame needs at least this many fixed (non-`___`) tokens to be credited through its tokens. */
export const MIN_FIXED_TOKENS = 2;

export type ConstituentContext = Pick<AnswerContext, 'lexicon'> & TestedItemsOptions;

/** What `constituentCredit` assigns to the constituents of one exercise (disjoint lists). */
export interface ConstituentCredit {
  good: ItemId[];
  /** Maps to FSRS `hard`: the sentence was missed or only almost right, and we do not know which word failed. */
  weak: ItemId[];
  /** Maps to FSRS `again`: blamed by the answer diff. */
  wrong: ItemId[];
}

// ---- patterns ---------------------------------------------------------------------------------

/** A fixed run's `tokens` are `arabicTokens`; `marked` are the same tokens with their shaddas (`arabicShaddaTokens`). */
type Part = { wild: true } | { wild: false; tokens: string[]; marked: string[] };

interface Pattern {
  itemId: ItemId;
  /**
   * False for a chunk or frame with fewer than `MIN_FIXED_TOKENS` fixed tokens: never credited, it only keeps a farther
   * homograph from being credited on its tokens (the chunk عليّ inside a sentence is not the word على).
   */
  credited: boolean;
  parts: Part[];
  /** Index into `parts` of the first fixed run. */
  first: number;
}

/** Patterns of one lexicon item, from every spelling it is recognised by (see `lexiconItemForms`). */
function patternsOf(item: LexiconItem): Pattern[] {
  const out: Pattern[] = [];
  const seen = new Set<string>();
  // `m` also yields the `f` form: `lexiconItemForms` lists every gender form after the preferred one.
  for (const form of lexiconItemForms(item, 'm')) {
    // "طالب / طالبة": alternatives are separate patterns, never one sequence of tokens.
    for (const alternative of form.ar.split('/')) {
      const segments = alternative.split('___');
      const parts: Part[] = [];
      segments.forEach((segment, i) => {
        const tokens = arabicTokens(segment);
        if (tokens.length > 0) parts.push({ wild: false, tokens, marked: arabicShaddaTokens(segment) ?? tokens });
        if (i < segments.length - 1 && !parts[parts.length - 1]?.wild) parts.push({ wild: true });
      });
      const fixed = parts.reduce((n, p) => n + (p.wild ? 0 : p.tokens.length), 0);
      if (fixed === 0) continue;
      const key = JSON.stringify(parts);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ itemId: item.id, credited: item.kind === 'word' || fixed >= MIN_FIXED_TOKENS, parts, first: parts[0]!.wild ? 1 : 0 });
    }
  }
  return out;
}

const indexCache = new WeakMap<object, Map<string, Pattern[]>>();

/** first fixed token -> patterns starting with it (cached per lexicon object). */
function patternIndex(lexicon: Record<string, LexiconItem>): Map<string, Pattern[]> {
  let idx = indexCache.get(lexicon);
  if (!idx) {
    idx = new Map();
    for (const item of Object.values(lexicon)) {
      if (item.kind !== 'word' && item.kind !== 'chunk' && item.kind !== 'frame') continue;
      for (const pattern of patternsOf(item)) {
        const head = (pattern.parts[pattern.first] as { tokens: string[] }).tokens[0]!;
        const list = idx.get(head) ?? [];
        list.push(pattern);
        idx.set(head, list);
      }
    }
    indexCache.set(lexicon, idx);
  }
  return idx;
}

/** Token indices of the fixed runs when `parts[i..]` matches with its run `i` starting exactly at token `s`. */
function matchFrom(parts: readonly Part[], i: number, tokens: readonly string[], s: number): number[] | undefined {
  const run = (parts[i] as { tokens: string[] }).tokens;
  for (let k = 0; k < run.length; k++) if (tokens[s + k] !== run[k]) return undefined;
  const here = run.map((_, k) => s + k);
  const end = s + run.length;
  if (i + 1 >= parts.length) return here;
  // parts[i + 1] is a wildcard of one or more tokens.
  if (i + 2 >= parts.length) return end < tokens.length ? here : undefined;
  for (let next = end + 1; next < tokens.length; next++) {
    const rest = matchFrom(parts, i + 2, tokens, next);
    if (rest) return [...here, ...rest];
  }
  return undefined;
}

/**
 * Items occurring in `text`, each with the indices (into `arabicTokens(text)`) of its fixed tokens. A wildcard's
 * tokens belong to no item here. Grammar items and under-specified chunks / frames are not matched (see top).
 */
export function constituentMatches(text: string, lexicon: Record<string, LexiconItem>): Map<ItemId, Set<number>> {
  const tokens = arabicTokens(text);
  const marked = arabicShaddaTokens(text);
  const idx = patternIndex(lexicon);
  // Hits by the tokens they cover; of several items on the same tokens, the ones closest in shadda win.
  const byTokens = new Map<string, { itemId: ItemId; credited: boolean; hit: number[]; distance: number }[]>();
  tokens.forEach((token, t) => {
    for (const pattern of idx.get(token) ?? []) {
      if (pattern.first === 1 && t < 1) continue; // a leading wildcard needs a token before the run
      const hit = matchFrom(pattern.parts, pattern.first, tokens, t);
      if (!hit) continue;
      const fixed = pattern.parts.flatMap((p) => (p.wild ? [] : p.marked));
      const distance = marked ? hit.reduce((d, k, i) => d + shaddaDistance(marked[k]!, fixed[i] ?? ''), 0) : 0;
      const key = hit.join(',');
      const list = byTokens.get(key) ?? [];
      list.push({ itemId: pattern.itemId, credited: pattern.credited, hit, distance });
      byTokens.set(key, list);
    }
  });
  const out = new Map<ItemId, Set<number>>();
  for (const list of byTokens.values()) {
    const min = Math.min(...list.map((h) => h.distance));
    for (const { itemId, credited, hit, distance } of list) {
      if (!credited || distance !== min) continue;
      const set = out.get(itemId) ?? new Set<number>();
      hit.forEach((k) => set.add(k));
      out.set(itemId, set);
    }
  }
  return out;
}

// ---- blame from the answer diff ---------------------------------------------------------------

/**
 * The correct text a diff was computed against (`same` + `added` segments) and the indices of its tokens the diff
 * marks: a token with a missing character (`added`), or next to characters the learner typed that do not belong
 * (`removed`). Undefined when the diff marks no token.
 */
function blamedTokens(diff: readonly DiffSegment[]): { text: string; blamed: Set<number> } | undefined {
  let text = '';
  const bad = new Set<number>();
  for (const seg of diff) {
    if (seg.type === 'same') text += seg.text;
    else if (seg.type === 'added') {
      for (let i = 0; i < seg.text.length; i++) bad.add(text.length + i);
      text += seg.text;
    } else if (seg.text.trim() !== '') {
      bad.add(text.length - 1);
      bad.add(text.length);
    }
  }
  const blamed = new Set<number>();
  arabicTokenSpans(text).forEach((span, i) => {
    for (let c = span.start; c < span.end; c++) if (bad.has(c)) blamed.add(i);
  });
  return blamed.size > 0 ? { text, blamed } : undefined;
}

// ---- credit -----------------------------------------------------------------------------------

/**
 * Word blame (`CheckResult.missed` of a speech answer, `CheckResult.blamed` of a typed one) in the shape `blamedTokens`
 * reads: the other tokens are `same`, the blamed ones `added` (a missing piece of the correct text).
 */
function wordsDiff(missed: { text: string; indices: number[] }): DiffSegment[] {
  const lost = new Set(missed.indices);
  return missed.text.split(' ').flatMap((token, i): DiffSegment[] => [
    ...(i > 0 ? [{ type: 'same' as const, text: ' ' }] : []),
    { type: lost.has(i) ? ('added' as const) : ('same' as const), text: token },
  ]);
}

/** Options of `constituentCredit`. */
export interface ConstituentOptions {
  /**
   * `texts` are ALTERNATIVE answers and it is not known which one the learner gave (ENG-02: "I said it right", a wrong
   * answer): only the items found in every one of them are credited, plus the words a diff blames.
   */
  requireAll?: boolean;
}

/**
 * Credit for the constituents of `texts` (the Arabic the learner had to produce or understand) given the verdict of
 * the exercise. `skip` = items already graded for this exercise by the whole-text match, which keep their own rules.
 */
export function constituentCredit(
  texts: readonly string[],
  result: Pick<CheckResult, 'verdict' | 'diff' | 'missed' | 'blamed'>,
  ctx: ConstituentContext,
  skip: readonly ItemId[] = [],
  opts?: ConstituentOptions,
): ConstituentCredit {
  const found = new Set<ItemId>();
  const per = texts.map((text) => new Set(constituentMatches(text, ctx.lexicon).keys()));
  for (const ids of per) for (const id of ids) if (!opts?.requireAll || per.every((other) => other.has(id))) found.add(id);

  const blamedIds = new Set<ItemId>();
  const words = result.missed ?? result.blamed;
  const blameDiff = result.diff ?? (words ? wordsDiff(words) : undefined);
  if (result.verdict === 'wrong' && blameDiff) {
    const blame = blamedTokens(blameDiff);
    if (blame) {
      for (const [id, indices] of constituentMatches(blame.text, ctx.lexicon)) {
        const blamedHere = [...indices].some((k) => blame.blamed.has(k));
        // With `requireAll` only the blamed words of the nearest alternative join the items every alternative shares.
        if (!opts?.requireAll || blamedHere) found.add(id);
        if (blamedHere) blamedIds.add(id);
      }
    }
  }

  const credit: ConstituentCredit = { good: [], weak: [], wrong: [] };
  for (const id of found) {
    if (skip.includes(id) || (ctx.introducedBefore && !ctx.introducedBefore(id))) continue;
    if (result.verdict === 'correct') credit.good.push(id);
    else if (result.verdict === 'wrong' && blamedIds.has(id)) credit.wrong.push(id);
    else credit.weak.push(id);
  }
  return credit;
}

// ---- the texts of each exercise ---------------------------------------------------------------

const arOf = (t: ArText, g: Gender): string => resolveGender(t, g).ar;

type Line = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
type Pair = Extract<Exercise, { kind: 'match_pairs' }>['pairs'][number];

export function constituentTextOfDialogueLine(line: Pick<Line, 'text' | 'open'>, g: Gender): string {
  // An unscripted turn (I44): its `text` is only a model answer, so no word inside it is credited or blamed.
  return line.open ? '' : arOf(line.text, g);
}

export function constituentTextOfPair(pair: Pair, g: Gender): string {
  return arOf(pair.ar, g);
}

/**
 * The Arabic texts the learner had to produce or understand in a graded exercise, for the learner's gender (the
 * same places `testedItems` looks, but only the form that was on screen). Empty for ungraded cards. A dialogue and
 * `match_pairs` are credited per line / pair (`constituentTextOfDialogueLine`, `constituentTextOfPair`), so they
 * return nothing here.
 */
export function constituentTexts(exercise: Exercise, ctx: { lexicon: Record<string, LexiconItem>; addressGender: Gender }): string[] {
  const g = ctx.addressGender;
  const ofItem = (id: string): string[] => {
    const item = ctx.lexicon[id];
    return item ? [arOf(item.text, g)] : [];
  };
  const ofPrompt = (p: ArText | string): string[] => (typeof p === 'string' ? ofItem(p) : [arOf(p, g)]);
  switch (exercise.kind) {
    case 'intro_card':
    case 'grammar_tip':
    case 'tip_card':
    case 'dialogue':
    case 'story':
    case 'match_pairs':
      return [];
    case 'listen_select':
      return ofPrompt(exercise.prompt);
    case 'read_select':
      return [arOf(exercise.prompt, g)];
    case 'translate_select':
    case 'what_would_you_say': {
      const o = exercise.options[exercise.answer];
      return o ? [arOf(o, g)] : [];
    }
    case 'tile_build':
      return [arOf(exercise.answer, g)];
    case 'tile_build_he':
    case 'type_translit':
      return [arOf(exercise.prompt, g)];
    case 'type_ar':
      return [...(exercise.answersByGender?.[g] ?? exercise.answers)];
    case 'listen_type':
      return [...ofPrompt(exercise.audio), ...exercise.answers];
    case 'fill_gap':
      return [arOf(exercise.sentence, g)];
    case 'speak':
    case 'say_he_to_ar':
      return [arOf(exercise.target, g)];
    case 'speak_respond':
      return exercise.expected.map((e) => arOf(e, g));
  }
}

// ---- alternatives (ENG-02) --------------------------------------------------------------------

/**
 * Every item a right answer to `exercise` credits: its whole-text items and the items inside its sentences, for the
 * learner's gender, without those `introducedBefore` rejects.
 */
export function creditedItems(exercise: Exercise, ctx: ConstituentContext & { addressGender: Gender }): ItemId[] {
  const inside = constituentTexts(exercise, ctx).flatMap((t) => [...constituentMatches(t, ctx.lexicon).keys()]);
  const accepted = inside.filter((id) => !ctx.introducedBefore || ctx.introducedBefore(id));
  return [...new Set([...testedItems(exercise, ctx.lexicon, ctx), ...accepted])];
}

/**
 * The alternative answers of `exercise` (`answerAlternatives`, each as `narrowToAlternative`) that are answers of their own:
 * an alternative that credits no item at all is a variant spelling of the first answer (البوسطة for بوسطة, وعليكم سلام)
 * and stands for it, so it is left out. At least the first alternative is returned. Undefined without alternatives.
 */
export function creditingAlternatives(exercise: Exercise, ctx: ConstituentContext & { addressGender: Gender }): Exercise[] | undefined {
  const count = answerAlternatives(exercise, ctx.addressGender)?.length ?? 0;
  if (count < 2) return undefined;
  const each = Array.from({ length: count }, (_, i) => narrowToAlternative(exercise, i, ctx.addressGender));
  const own = each.filter((one) => creditedItems(one, ctx).length > 0);
  return own.length > 0 ? own : [each[0]!];
}

/**
 * The whole-text items (`testedItems`) an exercise credits whichever of its accepted answers the learner gives, for either
 * gender (ENG-02): with alternative answers only those every alternative credits (whole text or inside a sentence; a
 * variant spelling stands for the first answer, `creditingAlternatives`). A review picks exercises for an item by this,
 * so any accepted answer still reviews the item it was picked for: one `speak_respond` alternative does not.
 */
export function testedItemsOfEveryAnswer(exercise: Exercise, lexicon: Record<string, LexiconItem>, opts?: TestedItemsOptions): ItemId[] {
  const tested = testedItems(exercise, lexicon, opts);
  const genders: Gender[] = ['m', 'f'];
  const sets = genders.flatMap((g) => {
    const ctx = { lexicon, addressGender: g, ...(opts?.introducedBefore ? { introducedBefore: opts.introducedBefore } : {}) };
    return (creditingAlternatives(exercise, ctx) ?? []).map((one) => new Set(creditedItems(one, ctx)));
  });
  return sets.length === 0 ? tested : tested.filter((id) => sets.every((s) => s.has(id)));
}
