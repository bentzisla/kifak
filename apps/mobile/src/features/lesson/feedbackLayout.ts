import type { Exercise, LexiconItem } from '@app/content-schema';

/**
 * Height budget of the feedback sheet's scrolling body (the "למה?" explanation, the correct answer, diffs).
 *
 * The sheet sits under the exercise's own ScrollView, which holds what the answer revealed (the Arabic with its
 * translation). A fixed 340 px body plus a milestone title that wraps to two lines (a streak badge shares the row)
 * made the sheet taller than the space left on a small phone: the exercise area collapsed and the sheet's bottom
 * was pushed off screen. The body now takes at most this share of the window and scrolls beyond it.
 */
export const FEEDBACK_BODY_MAX = 340;
export const FEEDBACK_BODY_WINDOW_SHARE = 0.3;

export function feedbackBodyMaxHeight(windowHeight: number): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) return FEEDBACK_BODY_MAX;
  return Math.min(FEEDBACK_BODY_MAX, Math.round(windowHeight * FEEDBACK_BODY_WINDOW_SHARE));
}

/** What the feedback sheet needs to know to decide on its "correct answer" card. */
export interface AnswerCardInput {
  kind: string;
  verdict: 'correct' | 'almost' | 'wrong';
  /** The kind of answer the learner gave (`typed` gets its own diff cards when almost). */
  answerKind?: string;
  skipped?: boolean;
  /** `speak_respond`: how many expected answers it lists. */
  expectedCount?: number;
  /** `CheckResult.matched`: which of them the learner said. */
  matched?: number;
}

/**
 * The label of the feedback sheet's "correct answer" card, or null when it shows none. A wrong answer, and an almost one
 * that has no diff cards, show the answer. Decision D4 (2026-10-25 audit, PLY-02): a correct `speak_respond` always
 * shows its model answer too, so a learner who answered without the recognizer ("I said it right") still sees and hears
 * it; "תשובה אפשרית" when several answers are listed and it is not known which one was said. match_pairs and dialogue
 * have their own cards.
 */
export function answerCardLabel(x: AnswerCardInput): string | null {
  if (x.kind === 'match_pairs' || x.kind === 'dialogue') return null;
  if (x.verdict === 'wrong') return 'התשובה הנכונה';
  if (x.verdict === 'almost') return x.answerKind === 'typed' ? null : 'התשובה הנכונה';
  if (x.kind !== 'speak_respond' || x.skipped) return null;
  return (x.expectedCount ?? 1) > 1 && x.matched === undefined ? 'תשובה אפשרית' : 'התשובה הנכונה';
}

/**
 * The Hebrew meaning a dictation shows after its check (Ben's report 2026-10-28, u12.l9: a correct answer showed nothing):
 * the authored `meaningHe`, else the item's first meaning when the audio is an item id. Undefined for other kinds.
 */
export function listenMeaning(exercise: Exercise, lexicon: Readonly<Record<string, LexiconItem>>): string | undefined {
  if (exercise.kind !== 'listen_type') return undefined;
  const authored = exercise.meaningHe?.trim();
  if (authored) return authored;
  return typeof exercise.audio === 'string' ? lexicon[exercise.audio]?.he[0] : undefined;
}
