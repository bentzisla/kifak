import { levelEstimate, type LevelEstimate, type LevelSection } from '@app/core';
import { useMemo } from 'react';

import { course, getUnit, useAppStore } from '@/data';

/** Lessons per unit assumed for units that have no content yet (every authored unit has 5 so far). */
const DEFAULT_LESSONS_PER_UNIT = 5;
/** Section 5 ("free play") has no planned units yet. */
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

/** The learner's level position and the time estimate to B2, from lessons finished and the daily goal. */
export function useLevel(dailyGoalOverride?: number): LevelEstimate {
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const completedLessons = useMemo(
    () => steps.slice(0, nextIndex).filter((st) => st.kind === 'lesson').length,
    [steps, nextIndex],
  );
  const sections = useMemo(plannedSections, []);
  return useMemo(
    () => levelEstimate({ sections, completedLessons, dailyGoalMinutes: dailyGoalOverride ?? minutes }),
    [sections, completedLessons, minutes, dailyGoalOverride],
  );
}
