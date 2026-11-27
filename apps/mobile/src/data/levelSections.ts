import { plannedLessonsOfUnwrittenUnit, type LevelSection } from '@app/core';

import { course, getUnit } from './content';

/** Empty sections (none currently; kept as a fallback). */
const DEFAULT_EMPTY_SECTION_LESSONS = 20;

/** Planned lessons per course section (authored lessons where they exist, `plannedLessonsOfUnwrittenUnit` for the rest): the level scale's input. */
export function plannedSections(): LevelSection[] {
  return course.course.sections.map((s) => {
    const units = s.units;
    const lessons = units.length
      ? units.reduce((n, u) => n + (getUnit(u.id)?.lessonsData.length ?? plannedLessonsOfUnwrittenUnit(s.id)), 0)
      : DEFAULT_EMPTY_SECTION_LESSONS;
    return { id: s.id, plannedLessons: lessons };
  });
}
