import { REFRESH_MIN_ITEMS, unusedItems, type PathStep } from '@app/core';

import { course } from '../content';
import { importanceOfId } from '../importance';
import { reviewStatesOf } from '../reviewable';
import type { AppState } from './types';

const unitOfStep = (step: PathStep): string => (step.kind === 'lesson' ? step.lessonId.split('.')[0]! : step.unitId);

function sectionOfUnit(unitId: string): number | undefined {
  return course.course.sections.find((s) => s.units.some((u) => u.id === unitId))?.id;
}

/**
 * The section the learner has just finished: set when the next step opens a new section, or when the path is done.
 * Undefined in the middle of a section and before the first step.
 */
export function finishedSectionId(steps: readonly PathStep[], nextIndex: number): number | undefined {
  const prev = steps[nextIndex - 1];
  if (!prev) return undefined;
  const prevSection = sectionOfUnit(unitOfStep(prev));
  const next = steps[nextIndex];
  if (!next) return prevSection;
  return sectionOfUnit(unitOfStep(next)) === prevSection ? undefined : prevSection;
}

/**
 * ADR 0009 §3, the section refresh: at the end of a section, the ids of the items the learner has not used for
 * 20 lessons or 14 days, most worth refreshing first. Empty in the middle of a section, and when fewer than
 * `REFRESH_MIN_ITEMS` are unused (the path then just carries on).
 */
export function sectionRefreshItems(state: Pick<AppState, 'steps' | 'path' | 'cards' | 'lessonProgress'>, now: Date): string[] {
  if (finishedSectionId(state.steps, state.path.nextIndex) === undefined) return [];
  const states = reviewStatesOf(state.cards);
  const unused = unusedItems(states, now, {
    lessonCompletedAt: Object.values(state.lessonProgress).map((p) => p.completedAt),
    importanceOf: importanceOfId,
  });
  return unused.length >= REFRESH_MIN_ITEMS ? unused.map((s) => s.itemId) : [];
}
