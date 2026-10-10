/*
 * What the lesson player knows about the exercise on screen, as the `ExerciseFacts` of a report (ADR 0011 §4). Pure.
 *
 * - `lessonId`: the session's lesson id. A warm-up exercise (a due review played before the lesson) has no source lesson
 *   in the session, so it carries the session's id too, and a review session carries its own `review.<day>`.
 * - `exerciseId`: `<lessonId>#<authored index>` (the content has no exercise ids of its own); a warm-up slot is `#w<i>`.
 * - the answer and the verdict are included once the exercise has been graded (`result`); before that the answer is only a draft.
 */
import type { Exercise, Gender, LexiconItem } from '@app/content-schema';
import type { Answer, CheckResult } from '@app/core';

import type { ExerciseFacts } from './build';
import { describeAnswer, describeExercise } from './describe';

export type FactsInput = {
  lessonId: string;
  /** `SessionExercise.authoredIndex`; negative for a warm-up slot. */
  authoredIndex: number;
  exercise: Exercise;
  gender: Gender;
  lexicon: Record<string, LexiconItem>;
  /** The answer that was submitted, once graded. */
  answer?: Answer;
  result?: CheckResult;
};

export function exerciseFacts(i: FactsInput): ExerciseFacts {
  const graded = i.result !== undefined && i.answer !== undefined;
  const position = i.authoredIndex < 0 ? `w${-1 - i.authoredIndex}` : String(i.authoredIndex);
  return {
    lessonId: i.lessonId,
    exerciseId: `${i.lessonId}#${position}`,
    exerciseKind: i.exercise.kind,
    prompt: describeExercise(i.exercise, i.gender, { lexicon: i.lexicon, ...(graded ? { answer: i.answer } : {}) }),
    ...(graded ? { answer: describeAnswer(i.exercise, i.answer!, i.gender) } : {}),
    ...(i.result === undefined ? {} : { verdict: i.result.verdict }),
  };
}
