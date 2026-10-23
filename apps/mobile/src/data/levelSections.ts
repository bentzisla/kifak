import type { LevelSection } from '@app/core';

import { course, getUnit } from './content';

/** Lessons per unit assumed for units that have no content yet (authored units have 5 or 6 lessons; Sections 5–9 plan 6). */
const DEFAULT_LESSONS_PER_UNIT = 5;
/** Empty sections (none currently; kept as a fallback). */
const DEFAULT_EMPTY_SECTION_LESSONS = 20;

/** Planned lessons per course section (authored lessons where they exist, an estimate for the rest): the level scale's input. */
export function plannedSections(): LevelSection[] {
  return course.course.sections.map((s) => {
    const units = s.units;
    const lessons = units.length
      ? units.reduce((n, u) => n + (getUnit(u.id)?.lessonsData.length ?? DEFAULT_LESSONS_PER_UNIT), 0)
      : DEFAULT_EMPTY_SECTION_LESSONS;
    return { id: s.id, plannedLessons: lessons };
  });
}
