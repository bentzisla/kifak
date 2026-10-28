import type { SessionSummary } from '@app/core';
import { create } from 'zustand';

import type { SessionOutcome } from '@/data';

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
  /** Set by the unit-test route and by the checkpoint route when it was opened by the offer (`?testOut=1`): the screen then reports a jump ahead. */
  testOut?: TestOutMarker;
  /**
   * Saving the result failed and NOTHING of it was saved (the record actions reject only then): the screen says so
   * instead of a normal success, and `retry` records it again (audit PLY-10). Resolves true once it is saved.
   */
  saveFailed?: { retry: () => Promise<boolean> };
}

export const useLastResult = create<{ last?: LastLessonResult; set: (r: LastLessonResult) => void }>((set) => ({
  set: (last) => set({ last }),
}));

/**
 * Records a finished session with `record` and hands the result to Lesson Complete (`useLastResult`), built by `build`
 * from what the record returned. When recording fails, the hand-off carries `saveFailed` with a retry that runs
 * `record` again (with the same session and time) and replaces the hand-off when it works. Never rejects.
 */
export async function recordAndHandOff(
  record: () => Promise<SessionOutcome>,
  build: (outcome: SessionOutcome | undefined) => LastLessonResult,
  what: string,
): Promise<void> {
  const attempt = async (): Promise<boolean> => {
    try {
      const outcome = await record();
      useLastResult.getState().set(build(outcome));
      return true;
    } catch (e) {
      console.warn(`[${what}] could not persist the result`, e instanceof Error ? e.message : String(e));
      useLastResult.getState().set({ ...build(undefined), saveFailed: { retry: attempt } });
      return false;
    }
  };
  await attempt();
}
