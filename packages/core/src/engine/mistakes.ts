import type { ArText, Exercise, Gender, ItemId, LexiconItem } from '@app/content-schema';
import { normalizeArabic, normalizeTranslit, scoreSpeech } from '../answer-match';
import { stripHebrewForTiles } from '../answer-match/translit';
import { normalizeHeMeaning } from '../text/hebrew';
import { allForms, isUserTaskLine, itemsForArabic, resolveGender, type AnswerContext, type CheckResult, type SimpleAnswer, type Answer } from './answers';
import { storyReplyOptions } from './story';

/**
 * Mistake classification (ADR 0018 §2): why a wrong first-try answer was wrong, by rules on the device. The type never
 * changes an FSRS grade; it feeds confusion pairs (§3), remedy cards (§4) and, later, the opt-in course statistics (§6).
 *
 * | type        | rule                                                                                                 |
 * | `gender`    | the answer is the OTHER `byGender` form of the target (or of a blamed item)                          |
 * | `order`     | `tile_build` / `tile_build_he`: the right tiles in a wrong order                                     |
 * | `confusion` | the answer (chosen option, typed text, transcript, or a distractor tile) is another lexicon item     |
 * | `msa`       | a typed or spoken answer contains a form of `content/lint/msa-blocklist.yaml` (`replacements[].msa`) |
 * | `other`     | none of the above                                                                                    |
 *
 * The rules are tried in that order (a gender slip is never also a confusion: both forms are the same item).
 * `dont_know`, a self-assessed miss (`self`), a skipped line and `match_pairs` say nothing about why: no mistake.
 */

export type MistakeType = 'confusion' | 'gender' | 'msa' | 'order' | 'other';

export interface Mistake {
  type: MistakeType;
  /** `confusion` only: the item the answer was instead of the tested one. */
  otherItemId?: ItemId;
}

export interface MistakeContext extends AnswerContext {
  /** The `msa` forms of the MSA blocklist (Arabic, any spelling); absent = the `msa` type is never found. */
  msaForms?: readonly string[];
}

/** A classified mistake and the item it is about (`confusion`: the tested item that was confused with `otherItemId`). */
export interface ClassifiedMistake extends Mistake {
  itemId?: ItemId;
}

/** What one answer (an exercise, a dialogue line or a story check) was meant to be and what the learner gave. */
interface Attempt {
  /** The Arabic the learner gave (chosen option, typed text, transcript, tiles joined). */
  ar?: string;
  /** Typed in Hebrew letters. */
  translit?: string;
  /** A Hebrew option or Hebrew tiles. */
  he?: string;
  /** The target, with its `byGender` forms (for `gender`). */
  target?: ArText;
  /** Other accepted answers of a `type_ar` for the other gender (`answersByGender`). */
  otherGenderAnswers?: readonly string[];
  /** Placed tiles and the target's tiles (`order`, distractor-tile `confusion`). */
  tiles?: { placed: readonly string[]; target: readonly string[]; hebrew: boolean };
  /** A spoken answer (fuzzy comparison for `gender`). */
  spoken?: boolean;
  /** `msa` is looked for in typed and spoken answers only. */
  msa?: boolean;
}

const MSA_CACHE = new WeakMap<readonly string[], string[][]>();

function msaSequences(forms: readonly string[]): string[][] {
  let seqs = MSA_CACHE.get(forms);
  if (!seqs) {
    seqs = forms.map((f) => normalizeArabic(f).split(' ').filter(Boolean)).filter((s) => s.length > 0);
    MSA_CACHE.set(forms, seqs);
  }
  return seqs;
}

/** True when `text` contains one of the blocklist forms as a whole-word sequence. */
export function containsMsa(text: string, forms: readonly string[]): boolean {
  const tokens = normalizeArabic(text).split(' ').filter(Boolean);
  return msaSequences(forms).some((seq) => {
    for (let i = 0; i + seq.length <= tokens.length; i++) if (seq.every((t, j) => tokens[i + j] === t)) return true;
    return false;
  });
}

const otherGender = (g: Gender): Gender => (g === 'm' ? 'f' : 'm');

/** The `ar` and `heTranslit` of the other gender's form of `text`, when it has one that differs from the addressed form. */
function otherGenderForm(text: ArText, g: Gender): ArText | undefined {
  if (!text.byGender) return undefined;
  const mine = resolveGender(text, g);
  const theirs = resolveGender(text, otherGender(g));
  return normalizeArabic(mine.ar) === normalizeArabic(theirs.ar) ? undefined : theirs;
}

const sameAr = (a: string, b: string) => normalizeArabic(a) === normalizeArabic(b);
const sameTranslit = (a: string, b: string) => normalizeTranslit(a) === normalizeTranslit(b);

function isGenderSlip(a: Attempt, blamed: readonly ItemId[], ctx: MistakeContext): boolean {
  const others: ArText[] = [];
  const add = (t: ArText | undefined) => t && others.push(t);
  if (a.target) add(otherGenderForm(a.target, ctx.addressGender));
  for (const id of blamed) {
    const item = ctx.lexicon[id];
    if (item) add(otherGenderForm(item.text, ctx.addressGender));
  }
  if (a.ar !== undefined) {
    const given = a.ar;
    if ((a.otherGenderAnswers ?? []).some((x) => sameAr(x, given))) return true;
    if (a.spoken) return others.some((o) => scoreSpeech(given, [o.ar]).verdict === 'correct');
    return others.some((o) => sameAr(o.ar, given));
  }
  if (a.translit !== undefined) {
    const given = a.translit;
    return others.some((o) => sameTranslit(o.heTranslit, given));
  }
  return false;
}

function isOrderSlip(a: Attempt): boolean {
  if (!a.tiles) return false;
  const norm = a.tiles.hebrew ? stripHebrewForTiles : normalizeArabic;
  const key = (xs: readonly string[]) => xs.map(norm).filter(Boolean).sort().join('\u0000');
  return a.tiles.placed.length > 0 && key(a.tiles.placed) === key(a.tiles.target);
}

/** Lexicon items whose Hebrew meaning (any of `he`) is `he`. */
function itemsForHebrew(he: string, lexicon: Record<string, LexiconItem>): ItemId[] {
  const key = normalizeHeMeaning(he);
  if (key === '') return [];
  return Object.values(lexicon)
    .filter((item) => item.he.some((h) => normalizeHeMeaning(h) === key))
    .map((item) => item.id);
}

/** Lexicon items one of whose forms has this transliteration. */
function itemsForTranslit(translit: string, lexicon: Record<string, LexiconItem>): ItemId[] {
  const key = normalizeTranslit(translit);
  if (key === '') return [];
  return Object.values(lexicon)
    .filter((item) => allForms(item.text).some((f) => normalizeTranslit(f.heTranslit) === key))
    .map((item) => item.id);
}

/** Prefers the items the lesson has introduced, as `itemsForArabic` does, so a later homograph is not named. */
function preferIntroduced(ids: readonly ItemId[], ctx: MistakeContext): ItemId[] {
  const intro = ctx.introducedBefore;
  if (!intro || ids.length < 2) return [...ids];
  const taught = ids.filter(intro);
  return taught.length > 0 ? taught : [...ids];
}

function confusionOf(a: Attempt, blamed: readonly ItemId[], ctx: MistakeContext): ClassifiedMistake | undefined {
  if (blamed.length === 0) return undefined;
  const blamedSet = new Set(blamed);
  const others = (ids: readonly ItemId[]) => preferIntroduced(ids.filter((id) => !blamedSet.has(id)), ctx);
  // Whole answer first: the chosen option, the typed text, the transcript or all the tiles together.
  let found: ItemId[] = [];
  if (a.ar !== undefined) found = others(itemsForArabic([a.ar], ctx.lexicon));
  else if (a.translit !== undefined) found = others(itemsForTranslit(a.translit, ctx.lexicon));
  else if (a.he !== undefined) found = others(itemsForHebrew(a.he, ctx.lexicon));
  if (found[0]) return { type: 'confusion', otherItemId: found[0], itemId: blamed[0]! };
  // A distractor tile that is an item, put where a tested item's tile belonged.
  if (a.tiles && !a.tiles.hebrew) {
    const target = new Set(a.tiles.target.map(normalizeArabic));
    const placed = new Set(a.tiles.placed.map(normalizeArabic));
    for (const tile of a.tiles.placed) {
      if (target.has(normalizeArabic(tile))) continue;
      const other = others(itemsForArabic([tile], ctx.lexicon))[0];
      if (!other) continue;
      // The tested item whose own word is missing from what was placed is the one this tile stood in for.
      const missing = blamed.find((id) => {
        const item = ctx.lexicon[id];
        return item !== undefined && !allForms(item.text).some((f) => placed.has(normalizeArabic(f.ar)));
      });
      return { type: 'confusion', otherItemId: other, itemId: missing ?? blamed[0]! };
    }
  }
  return undefined;
}

function classifyAttempt(a: Attempt | undefined, blamed: readonly ItemId[], ctx: MistakeContext): ClassifiedMistake | undefined {
  if (!a) return undefined;
  if (isGenderSlip(a, blamed, ctx)) return { type: 'gender' };
  if (isOrderSlip(a)) return { type: 'order' };
  const confusion = confusionOf(a, blamed, ctx);
  if (confusion) return confusion;
  if (a.msa && ctx.msaForms && a.ar !== undefined && containsMsa(a.ar, ctx.msaForms)) return { type: 'msa' };
  return { type: 'other' };
}

const tokensOf = (s: string) => s.trim().split(/\s+/).filter(Boolean);

function speechAttempt(answer: SimpleAnswer, target: ArText): Attempt | undefined {
  return answer.kind === 'stt' ? { ar: answer.transcript, target, spoken: true, msa: true } : undefined;
}

function tilesAttempt(answer: SimpleAnswer, target: ArText, g: Gender): Attempt | undefined {
  if (answer.kind !== 'tiles') return undefined;
  return { ar: answer.tiles.join(' '), target, tiles: { placed: answer.tiles, target: tokensOf(resolveGender(target, g).ar), hebrew: false } };
}

type DialogueLine = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
type StoryLine = Extract<Exercise, { kind: 'story' }>['lines'][number];

function lineAttempt(line: DialogueLine, answer: SimpleAnswer, g: Gender): Attempt | undefined {
  switch (line.userTask) {
    case 'select': {
      if (answer.kind !== 'choice') return undefined;
      const chosen = line.options?.[answer.index];
      const correct = line.options?.[line.answer ?? -1];
      return chosen ? { ar: resolveGender(chosen, g).ar, ...(correct ? { target: correct } : {}) } : undefined;
    }
    case 'tile_build':
      return tilesAttempt(answer, line.text, g);
    case 'say':
      // An unscripted turn (I44) has no target: only an MSA form in the answer is a mistake.
      if (line.open) {
        if (answer.kind === 'typed') return answer.mode === 'ar' ? { ar: answer.text, msa: true } : { translit: answer.text, msa: true };
        return answer.kind === 'stt' ? { ar: answer.transcript, spoken: true, msa: true } : undefined;
      }
      // ADR 0021 §3: as `say_he_to_ar`, spoken or (speaking off) typed like its `type_ar`.
      if (answer.kind === 'typed') return answer.mode === 'ar' ? { ar: answer.text, target: line.text, msa: true } : { translit: answer.text, target: line.text, msa: true };
      return speechAttempt(answer, line.text);
    default:
      return speechAttempt(answer, line.text);
  }
}

function storyCheckAttempt(line: StoryLine, answer: SimpleAnswer): Attempt | undefined {
  const check = line.check;
  if (!check) return undefined;
  switch (check.kind) {
    case 'meaning': {
      const he = answer.kind === 'choice' ? check.optionsHe[answer.index] : undefined;
      return he === undefined ? undefined : { he };
    }
    case 'reply': {
      const chosen = answer.kind === 'choice' ? storyReplyOptions(line).options[answer.index] : undefined;
      return chosen ? { ar: chosen.ar, target: line.text } : undefined;
    }
    case 'build':
      return answer.kind === 'tiles' ? { ar: answer.tiles.join(' '), tiles: { placed: answer.tiles, target: tokensOf(line.text.ar), hebrew: false } } : undefined;
  }
}

function exerciseAttempt(exercise: Exercise, answer: Answer, ctx: MistakeContext): Attempt | undefined {
  const g = ctx.addressGender;
  switch (exercise.kind) {
    case 'listen_select':
    case 'read_select': {
      const he = answer.kind === 'choice' ? exercise.options[answer.index] : undefined;
      return he === undefined ? undefined : { he };
    }
    case 'translate_select':
    case 'what_would_you_say': {
      const chosen = answer.kind === 'choice' ? exercise.options[answer.index] : undefined;
      const correct = exercise.options[exercise.answer];
      return chosen ? { ar: resolveGender(chosen, g).ar, ...(correct ? { target: correct } : {}) } : undefined;
    }
    case 'fill_gap': {
      const chosen = answer.kind === 'choice' ? exercise.options[answer.index] : undefined;
      return chosen === undefined ? undefined : { ar: chosen };
    }
    case 'tile_build':
      return answer.kind === 'tiles' ? tilesAttempt(answer, exercise.answer, g) : undefined;
    case 'tile_build_he':
      return answer.kind === 'tiles'
        ? { he: answer.tiles.join(' '), tiles: { placed: answer.tiles, target: tokensOf(exercise.answerHe), hebrew: true } }
        : undefined;
    case 'type_ar':
    case 'listen_type': {
      if (answer.kind !== 'typed') return undefined;
      const audio = exercise.kind === 'listen_type' ? exercise.audio : undefined;
      const target = typeof audio === 'string' ? ctx.lexicon[audio]?.text : audio;
      const otherGenderAnswers = exercise.kind === 'type_ar' ? exercise.answersByGender?.[otherGender(g)] : undefined;
      const common = { ...(target ? { target } : {}), ...(otherGenderAnswers ? { otherGenderAnswers } : {}), msa: true };
      return answer.mode === 'ar' ? { ar: answer.text, ...common } : { translit: answer.text, ...common };
    }
    case 'type_translit':
      return answer.kind === 'typed' ? { translit: answer.text, target: exercise.prompt } : undefined;
    case 'speak':
    case 'say_he_to_ar':
      return answer.kind === 'stt' ? speechAttempt(answer, exercise.target) : undefined;
    case 'speak_respond':
      return answer.kind === 'stt' ? speechAttempt(answer, exercise.expected[0]!) : undefined;
    default:
      return undefined;
  }
}

/**
 * The mistake of one wrong answer to a single-answer exercise (not a dialogue, story or `match_pairs`: see
 * `classifyLineMistake` / `classifyStoryCheckMistake`), or `undefined` when the verdict is not `wrong` or the answer
 * says nothing about why (`dont_know`, `self`, `skipped`). `blamed` are the items the answer marked wrong (the whole-text
 * items, and the items inside a sentence the diff blames): a confusion needs one of them.
 */
export function classifyMistake(
  exercise: Exercise,
  answer: Answer,
  result: Pick<CheckResult, 'verdict' | 'skipped'>,
  blamed: readonly ItemId[],
  ctx: MistakeContext,
): ClassifiedMistake | undefined {
  if (result.verdict !== 'wrong' || result.skipped) return undefined;
  return classifyAttempt(exerciseAttempt(exercise, answer, ctx), blamed, ctx);
}

/** `classifyMistake` for one user line of a dialogue. */
export function classifyLineMistake(
  line: DialogueLine,
  answer: SimpleAnswer,
  result: Pick<CheckResult, 'verdict' | 'skipped'>,
  blamed: readonly ItemId[],
  ctx: MistakeContext,
): ClassifiedMistake | undefined {
  if (result.verdict !== 'wrong' || result.skipped || !isUserTaskLine(line)) return undefined;
  return classifyAttempt(lineAttempt(line, answer, ctx.addressGender), blamed, ctx);
}

/** `classifyMistake` for one check of a story. */
export function classifyStoryCheckMistake(
  line: StoryLine,
  answer: SimpleAnswer,
  result: Pick<CheckResult, 'verdict'>,
  blamed: readonly ItemId[],
  ctx: MistakeContext,
): ClassifiedMistake | undefined {
  if (result.verdict !== 'wrong') return undefined;
  return classifyAttempt(storyCheckAttempt(line, answer), blamed, ctx);
}
