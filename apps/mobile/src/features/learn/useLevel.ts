import { cappedCompletedLessons, catchUpLessons, catchUpLevelCap, levelEstimate, studyPace, type LevelEstimate } from '@app/core';
import { useMemo } from 'react';

import { getLesson, plannedSections, useAppStore } from '@/data';

const teachesWords = (lessonId: string) => (getLesson(lessonId)?.newItems.length ?? 0) > 0;

/** The level estimate, and how many catch-up lessons that teach words (ADR 0023) are still unplayed. */
export type LearnerLevel = LevelEstimate & { openCatchUp: number };

/**
 * The learner's level position and time-to-B2 estimate. While catch-up lessons are unplayed, the level stays below the
 * first level they belong to (ADR 0023 §5); `completedLessons` stays the real count.
 * Pace comes from recent XP history when available; otherwise the daily goal.
 * `paceOverrideMinutes` is a what-if (e.g. double pace) that keeps the same progress snapshot.
 */
export function useLevel(paceOverrideMinutes?: number): LearnerLevel {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const recentXpDays = useAppStore((s) => s.recentXpDays);
  const open = useMemo(() => catchUpLessons(steps, path.newBefore), [steps, path]);
  const completedLessons = useMemo(
    () => steps.slice(0, path.nextIndex).filter((st) => st.kind === 'lesson').length - open.length,
    [steps, path, open],
  );
  const sections = useMemo(plannedSections, []);
  const pace = useMemo(
    () => studyPace({ recentXpByDay: recentXpDays, dailyGoalMinutes: minutes }),
    [recentXpDays, minutes],
  );
  return useMemo(
    () => ({
      ...levelEstimate({
        sections,
        // Only a catch-up lesson that teaches words holds the level back (a story lesson added later teaches none).
        completedLessons: cappedCompletedLessons(sections, completedLessons, catchUpLevelCap(open.filter(teachesWords))),
        dailyGoalMinutes: minutes,
        paceMinutesPerDay: paceOverrideMinutes ?? pace.minutesPerDay,
        paceSource: pace.fromHistory ? 'history' : 'goal',
        paceActiveDays: pace.activeDays,
      }),
      completedLessons,
      openCatchUp: open.filter(teachesWords).length,
    }),
    [sections, completedLessons, open, minutes, pace, paceOverrideMinutes],
  );
}
