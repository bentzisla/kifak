import type { SessionSummary } from '@app/core';
import { create } from 'zustand';

import type { SessionOutcome } from '@/data';

/**
 * Hand-off from the lesson player to the lesson-complete screen.
 * The player sets it right before navigating to /lesson-complete; the store has already persisted it.
 */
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
}

export const useLastResult = create<{ last?: LastLessonResult; set: (r: LastLessonResult) => void }>((set) => ({
  set: (last) => set({ last }),
}));
