import type { SessionSummary } from '@/data/types';
import { create } from 'zustand';

/**
 * Hand-off from the lesson player to the lesson-complete screen.
 * The player sets it right before navigating to /lesson-complete; the store has already persisted it.
 */
export interface LastLessonResult {
  lessonId: string;
  summary: SessionSummary;
  /** Path step index that was played; replays of done lessons keep their index. */
  stepIndex: number;
}

export const useLastResult = create<{ last?: LastLessonResult; set: (r: LastLessonResult) => void }>((set) => ({
  set: (last) => set({ last }),
}));
