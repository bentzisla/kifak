/*
 * What the lesson player knows about the exercise on screen, as the `ExerciseFacts` of a report (ADR 0011 §4). Pure.
 *
 * - `lessonId`: the session's lesson id. A warm-up exercise (a due review played before the lesson) has no source lesson
 *   in the session, so it carries the session's id too, and a review session carries its own `review.<day>`.
 * - `exerciseId`: `<lessonId>#<authored index>` (the content has no exercise ids of its own); a warm-up slot is `#w<i>`, the remedy card that opens a lesson (ADR 0018 §4) `#remedy`.
 * - the answer and the verdict are included once the exercise has been graded (`result`); before that the answer is only a draft.
 */
import type { Exercise, Gender, LexiconItem } from '@app/content-schema';
import { REMEDY_AUTHORED_INDEX, type Answer, type CheckResult } from '@app/core';

import type { ExerciseFacts } from './build';
import { describeAnswer, describeExercise, type TipText } from './describe';

export type FactsInput = {
  lessonId: string;
  /** `SessionExercise.authoredIndex`; negative for a warm-up slot, `REMEDY_AUTHORED_INDEX` for the remedy card. */
  authoredIndex: number;
  exercise: Exercise;
  gender: Gender;
  lexicon: Record<string, LexiconItem>;
  /** The unit's tip, for a `grammar_tip` exercise (it carries no text of its own). */
  grammarTip?: TipText;
  /** The answer that was submitted, once graded. */
  answer?: Answer;
  result?: CheckResult;
};

export function exerciseFacts(i: FactsInput): ExerciseFacts {
  const graded = i.result !== undefined && i.answer !== undefined;
  const position = i.authoredIndex === REMEDY_AUTHORED_INDEX ? 'remedy' : i.authoredIndex < 0 ? `w${-1 - i.authoredIndex}` : String(i.authoredIndex);
  const tip = i.exercise.kind === 'tip_card' ? i.exercise : i.exercise.kind === 'grammar_tip' ? i.grammarTip : undefined;
  return {
    lessonId: i.lessonId,
    exerciseId: `${i.lessonId}#${position}`,
    exerciseKind: i.exercise.kind,
    prompt: describeExercise(i.exercise, i.gender, {
      lexicon: i.lexicon,
      ...(i.grammarTip ? { grammarTip: i.grammarTip } : {}),
      ...(graded ? { answer: i.answer } : {}),
    }),
    // Shown in the report sheet so the learner can point at what is wrong; never sent (assemble() picks the wire fields).
    ...(tip ? { tip: { titleHe: tip.titleHe, bodyHe: tip.bodyHe } } : {}),
    ...(graded ? { answer: describeAnswer(i.exercise, i.answer!, i.gender) } : {}),
    ...(i.result === undefined ? {} : { verdict: i.result.verdict }),
  };
}
