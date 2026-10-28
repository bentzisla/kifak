import type { Exercise, Gender, GlossSpan, LexiconItem } from '@app/content-schema';
import { constituentTextOfDialogueLine, constituentTexts } from '../engine/constituents';
import type { SubmitOptions } from '../engine/session';
import { isUserTaskLine } from '../engine/answers';
import { arabicTapGloss, glossHintMode, hebrewPromptArabic, hebrewTapGloss, revealedItems, type GlossHintMode, type TapGloss } from '../text/context-gloss';
import {
  choiceAnswerGloss,
  glossConcealFor,
  lookupHebrewGloss,
  lookupHomographGlosses,
  lookupWordGloss,
  type GlossConceal,
  type WordGloss,
} from '../text/word-gloss';
import { nextGlossHint, revealedOf, submitHintMode, type GlossHint, type GlossPlace, type RevealedHint } from './hints';

/**
 * The lesson's gloss and hint policy (ADR 0020), outside the player (audit ARC-08): which meanings a tapped word shows,
 * which of them is a hint, whether a tap takes the hint, and what the hints taken cost when the answer is submitted.
 * The player keeps the state (the open popup, the hints of this showing) and the layout; every rule is here and tested.
 */

/** Where a word was tapped: its sentence, the sentence's words and, for Arabic, its authored phrase spans. */
export interface GlossWhere extends GlossPlace {
  lang: 'ar' | 'he';
  words: readonly string[];
  /** Authored meanings of word runs of this Arabic sentence (`ArText.glosses`). */
  spans?: readonly GlossSpan[];
  /** A Hebrew text's own Arabic (a dialogue line's hint), instead of the exercise's answer. */
  arabic?: readonly string[];
}

export interface ExerciseGlosses {
  /** How a gloss is a hint in this exercise now (`none` once the answer is checked). */
  hintMode: GlossHintMode;
  /** Every meaning licensed for a spelling: the one unambiguous word, else the exercise's own choice, else every meaning of a homograph. */
  lookup(token: string): WordGloss[];
  /** The gloss of a word in its sentence (ADR 0020 §1): the phrase it belongs to, its meaning, and whether it is a hint. */
  tap(where: GlossWhere): TapGloss | undefined;
  /** What a tap on `token` shows: a word's own `fixed` meaning, else its gloss in context (`where`), else `lookup`. */
  glossesOf(token: string, fixed?: WordGloss, where?: GlossWhere): { glosses: WordGloss[]; tap?: TapGloss };
}

const NOTHING_CONCEALED: GlossConceal = { meanings: [], translits: [] };

/**
 * The glosses of the exercise on screen. Before the check the answer's own meaning stays concealed and a gloss that
 * gives it away is a hint; once the answer is `answered` nothing is left to give away, so everything glosses freely.
 */
export function exerciseGlosses(args: {
  exercise: Exercise | undefined;
  answered: boolean;
  gender: Gender;
  lexicon: Record<string, LexiconItem>;
  /** Item ids the learner has met by this exercise (`introducedIdsAt`). */
  introducedIds: ReadonlySet<string>;
  lessonOrder: readonly string[];
}): ExerciseGlosses {
  const { exercise, answered, gender, lexicon, introducedIds, lessonOrder } = args;
  const conceal = exercise && !answered ? glossConcealFor(exercise, gender) : NOTHING_CONCEALED;
  const hintMode = glossHintMode(exercise?.kind, answered);
  const answerArabic = exercise ? hebrewPromptArabic(exercise, gender) : [];
  const lookup = (token: string): WordGloss[] => {
    const one =
      lookupWordGloss({ token, lexicon, introducedIds, gender, conceal }) ??
      lookupHebrewGloss({ token, lexicon, introducedIds, gender, conceal }) ??
      choiceAnswerGloss({ exercise, token, lexicon, gender });
    if (one) return [one];
    return lookupHomographGlosses({ token, lexicon, introducedIds, lessonOrder, gender, conceal });
  };
  // A Hebrew prompt word opens only Arabic of the exercise's own answer (or of its own line).
  const tap = (where: GlossWhere): TapGloss | undefined => {
    const common = { lexicon, introducedIds, gender, lessonOrder, conceal, words: where.words, index: where.index };
    return where.lang === 'ar'
      ? arabicTapGloss({ ...common, spans: where.spans, hintable: hintMode === 'exercise' })
      : hebrewTapGloss({ ...common, answerArabic: where.arabic ?? answerArabic, hintMode });
  };
  const glossesOf = (token: string, fixed?: WordGloss, where?: GlossWhere) => {
    if (fixed) return { glosses: [fixed] };
    if (!where) return { glosses: lookup(token) };
    const t = tap(where);
    return { glosses: t?.words ?? [], ...(t ? { tap: t } : {}) };
  };
  return { hintMode, lookup, tap, glossesOf };
}

/**
 * A tap on word `id`: the popup it opens (or closes), whether the tap itself takes the hint, and the production hint it
 * reveals. Once a hint was taken in this showing, further hints open at once and each one shown is recorded. A learner
 * who has taken a hint before on this device (`hintCostSeen`) knows its cost: the hint opens at once too, and is taken
 * (Ben's report 2026-10-25, u10.l8: "don't show this again"). The "רמז" chip and the feedback's hint list still say it.
 */
export function glossTap(args: {
  open: GlossHint | null;
  id: string;
  glosses: readonly WordGloss[];
  tap?: TapGloss;
  where?: GlossWhere;
  hintMode: GlossHintMode;
  /** A hint was already taken in this showing. */
  hinted: boolean;
  hintCostSeen: boolean;
}): { open: GlossHint | null; takesHint: boolean; revealed?: RevealedHint } {
  const open = nextGlossHint(args.open, args.id, args.glosses, args.tap, args.where);
  const takesHint = !args.hinted && !!open?.hint && args.hintMode !== 'none' && args.hintCostSeen;
  const revealed = open && (args.hinted || takesHint) ? revealedHint(open, args.hintMode) : undefined;
  return { open, takesHint, ...(revealed ? { revealed } : {}) };
}

/** The production hint `open` reveals when it is taken (ADR 0020 §5): only in `items` mode. */
export function revealedHint(open: GlossHint | null, hintMode: GlossHintMode): RevealedHint | undefined {
  return hintMode === 'items' ? revealedOf(open) : undefined;
}

/**
 * What the hints of this showing cost when the answer is submitted (ADR 0020 §3, §5): a recognition hint (or
 * speak_respond's "הצגת התשובה", I10) grades the exercise `hard`; production hints grade the items they showed `hard`.
 */
export function hintSubmitOptions(args: {
  exercise: Exercise;
  hinted: boolean;
  revealed: readonly RevealedHint[];
  ctx: { lexicon: Record<string, LexiconItem>; addressGender: Gender };
}): SubmitOptions {
  const { exercise, ctx } = args;
  const mode = submitHintMode(exercise.kind);
  if (mode === 'exercise') return { hinted: args.hinted };
  if (mode !== 'items' || args.revealed.length === 0) return {};
  const texts =
    exercise.kind === 'dialogue'
      ? exercise.lines.filter(isUserTaskLine).map((line) => constituentTextOfDialogueLine(line, ctx.addressGender))
      : constituentTexts(exercise, ctx);
  return { hintedItems: revealedItems({ texts, revealed: args.revealed, lexicon: ctx.lexicon }) };
}
