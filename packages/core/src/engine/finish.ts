import type { ItemId, Lesson } from '@app/content-schema';
import { lessonXp } from '../progress';
import type { Grade } from '../srs';
import type { SessionState } from './session';

export interface SessionSummary {
  /** First-try correct / graded exercises, 0..1; `almost` counts as correct. 1 if nothing was graded. */
  accuracy: number;
  xp: number;
  newItemsLearned: ItemId[];
  /**
   * One FSRS grade per item the lesson graded (a whole-text match, or an item inside a sentence) or introduced
   * (`lesson.newItems`): wrong at least once -> again, else almost or weak at least once -> hard, else good.
   * A new item with no in-lesson evidence is good: its intro card was its first exposure.
   */
  itemGrades: { itemId: ItemId; grade: Grade }[];
  graded: number;
  firstTryCorrect: number;
}

const SPEAK_KINDS = new Set<string>(['speak', 'speak_respond']);

export function finishSession(state: SessionState, lesson: Lesson): SessionSummary {
  const graded = state.totalGraded;
  const firstTryCorrect = Object.values(state.firstTry).filter((v) => v !== 'wrong').length;
  const accuracy = graded === 0 ? 1 : firstTryCorrect / graded;
  // Count only speak exercises that were actually answered (have a firstTry entry).
  // firstTry keys are slot indices into state.exercises.
  const speakCount = state.exercises.reduce((count, ex, slot) => {
    return count + (SPEAK_KINDS.has(ex.exercise.kind) && state.firstTry.hasOwnProperty(slot) ? 1 : 0);
  }, 0);
  const itemGrades = Object.entries(state.itemOutcomes).map(([itemId, o]) => ({
    itemId,
    grade: (o.wrong ? 'again' : o.almost || o.weak ? 'hard' : 'good') as Grade,
  }));
  const hasGrade = new Set(itemGrades.map((g) => g.itemId));
  for (const itemId of lesson.newItems) {
    if (hasGrade.has(itemId)) continue;
    hasGrade.add(itemId);
    itemGrades.push({ itemId, grade: 'good' });
  }
  return {
    accuracy,
    xp: lessonXp({ accuracy, speakCount }),
    newItemsLearned: [...lesson.newItems],
    itemGrades,
    graded,
    firstTryCorrect,
  };
}
