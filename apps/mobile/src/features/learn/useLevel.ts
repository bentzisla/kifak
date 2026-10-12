import { levelEstimate, studyPace, type LevelEstimate, type LevelSection } from '@app/core';
import { useMemo } from 'react';

import { course, getUnit, useAppStore } from '@/data';

/** Lessons per unit assumed for units that have no content yet (authored units have 5 or 6 lessons; Sections 5–9 plan 6). */
const DEFAULT_LESSONS_PER_UNIT = 5;
/** Empty sections (none currently; kept as a fallback). */
const DEFAULT_EMPTY_SECTION_LESSONS = 20;

/** Planned lessons per course section (authored lessons where they exist, an estimate for the rest). */
function plannedSections(): LevelSection[] {
  return course.course.sections.map((s) => {
    const units = s.units;
    const lessons = units.length
      ? units.reduce((n, u) => n + (getUnit(u.id)?.lessonsData.length ?? DEFAULT_LESSONS_PER_UNIT), 0)
      : DEFAULT_EMPTY_SECTION_LESSONS;
    return { id: s.id, plannedLessons: lessons };
  });
}

/**
 * The learner's level position and time-to-B2 estimate.
 * Pace comes from recent XP history when available; otherwise the daily goal.
 * `paceOverrideMinutes` is a what-if (e.g. double pace) that keeps the same progress snapshot.
 */
export function useLevel(paceOverrideMinutes?: number): LevelEstimate {
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const recentXpDays = useAppStore((s) => s.recentXpDays);
  const completedLessons = useMemo(
    () => steps.slice(0, nextIndex).filter((st) => st.kind === 'lesson').length,
    [steps, nextIndex],
  );
  const sections = useMemo(plannedSections, []);
  const pace = useMemo(
    () => studyPace({ recentXpByDay: recentXpDays, dailyGoalMinutes: minutes }),
    [recentXpDays, minutes],
  );
  return useMemo(
    () =>
      levelEstimate({
        sections,
        completedLessons,
        dailyGoalMinutes: minutes,
        paceMinutesPerDay: paceOverrideMinutes ?? pace.minutesPerDay,
        paceSource: pace.fromHistory ? 'history' : 'goal',
        paceActiveDays: pace.activeDays,
      }),
    [sections, completedLessons, minutes, pace, paceOverrideMinutes],
  );
}
