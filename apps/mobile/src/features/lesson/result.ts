import type { SessionSummary } from '@app/core';
import { create } from 'zustand';

import type { SessionOutcome } from '@/data';
import { reportError } from '@/features/errors/report';

/**
 * Hand-off from the lesson player to the lesson-complete screen.
 * The player sets it right before navigating to /lesson-complete; the store has already persisted it.
 */
/** A finished test-out (ADR 0008 §6): a unit test, or a checkpoint that was reached through the "jump ahead" offer. */
export interface TestOutMarker {
  kind: 'unittest' | 'checkpoint';
  unitId: string;
  passed: boolean;
  /** Lesson steps passing marked completed (0 when it failed, or when persisting failed). */
  completedLessons: number;
}

export interface LastLessonResult {
  lessonId: string;
  summary: SessionSummary;
  /** Path step index that was played; replays of done lessons keep their index. */
  stepIndex: number;
  /**
   * What the session earned (XP v2, words strengthened, challenge level changes, the checkpoint verdict), as returned by
   * `recordLessonResult` / `recordReviewResult` / `recordCheckpointResult`. Absent when persisting the result failed:
   * the screen then falls back to the summary.
   */
  outcome?: SessionOutcome;
  /**
   * Set when persisting the result failed (audit PLY-10): saves it again (the summary is still in memory). The complete
   * screen says the lesson was not saved and offers to try again.
   */
  retrySave?: () => Promise<SessionOutcome>;
  /** Set by the unit-test route and by the checkpoint route when it was opened by the offer (`?testOut=1`): the screen then reports a jump ahead. */
  testOut?: TestOutMarker;
}

/**
 * Persists a finished session with `save` (`recordLessonResult` and its kin). A failure is reported (client errors) and
 * returned as `retrySave` instead of being swallowed, so the complete screen can tell the learner and try again.
 */
export async function persistResult(what: string, save: () => Promise<SessionOutcome>): Promise<Pick<LastLessonResult, 'outcome' | 'retrySave'>> {
  try {
    return { outcome: await save() };
  } catch (e) {
    console.warn(`[${what}] could not persist the result`, e);
    reportError('promise', e);
    return { retrySave: save };
  }
}

export const useLastResult = create<{ last?: LastLessonResult; set: (r: LastLessonResult) => void }>((set) => ({
  set: (last) => set({ last }),
}));
