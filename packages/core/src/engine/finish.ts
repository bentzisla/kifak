import type { ItemId, Lesson } from '@app/content-schema';
import { lessonXp } from '../progress';
import type { Grade } from '../srs';
import type { SessionState } from './session';

export interface SessionSummary {
  /** First-try correct / graded exercises, 0..1; `almost` counts as correct. 1 if nothing was graded. */
  accuracy: number;
  xp: number;
  newItemsLearned: ItemId[];
  /** One FSRS grade per tested item: wrong at least once -> again, else almost at least once -> hard, else good. */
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
    grade: (o.wrong ? 'again' : o.almost ? 'hard' : 'good') as Grade,
  }));
  return {
    accuracy,
    xp: lessonXp({ accuracy, speakCount }),
    newItemsLearned: [...lesson.newItems],
    itemGrades,
    graded,
    firstTryCorrect,
  };
}
