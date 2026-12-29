import { sectionBoundary, sectionRefreshGate, unusedItems, type PathStep, type SectionRefreshGate } from '@app/core';

import { course } from '../content';
import { importanceOfId } from '../importance';
import { reviewStatesOf } from '../reviewable';
import { foldRiderIds, reviewableOf } from './buildReview';
import type { AppState } from './types';

/*
 * The section refresh (ADR 0009 §3, amended 2026-10-10): at the end of every section the learner refreshes the items
 * they have not used for 20 lessons or 14 days, and the next section does not open until one refresh session was
 * played to the end. The decision is core's `sectionRefreshGate`; this file feeds it from the store: which section a
 * unit is in, the refreshes already finished (`sectionRefreshes`, derived from the event log) and how many unused
 * items a refresh can actually test right now.
 */

/** The section (`course.sections[].id`) a unit belongs to. */
export function sectionOfUnit(unitId: string): number | undefined {
  return course.course.sections.find((s) => s.units.some((u) => u.id === unitId))?.id;
}

/**
 * The section the learner has just finished: set when the next step opens a new section, or when the path is done.
 * Undefined in the middle of a section and before the first step.
 */
export function finishedSectionId(steps: readonly PathStep[], nextIndex: number): number | undefined {
  return sectionBoundary(steps, nextIndex, sectionOfUnit)?.sectionId;
}

/** The web e2e harness plays the authored path only (`features/lesson/e2e.ts`): the root layout turns the gate off. */
let enabled = true;
export function setSectionRefreshEnabled(value: boolean): void {
  enabled = value;
}

export type SectionRefreshState = {
  gate: SectionRefreshGate;
  /** While the gate is closed: the unused items a refresh can test, most worth refreshing first (all of them, not just one session's 15). */
  items: string[];
};

export type SectionRefreshInput = Pick<AppState, 'steps' | 'path' | 'cards' | 'lessonProgress' | 'sectionRefreshes'>;

const OPEN: SectionRefreshState = { gate: { kind: 'open' }, items: [] };

/** One remembered answer: the inputs are store fields replaced on every change, so identity is the cache key. */
let memo: { input: SectionRefreshInput; minute: number; value: SectionRefreshState } | undefined;
const sameInput = (a: SectionRefreshInput, b: SectionRefreshInput): boolean =>
  a.steps === b.steps && a.path.nextIndex === b.path.nextIndex && a.cards === b.cards && a.lessonProgress === b.lessonProgress && a.sectionRefreshes === b.sectionRefreshes;

/**
 * The section refresh gate as it stands now, with the items to refresh. Remembered for the same store fields and
 * minute, because the unused items are checked against the lessons played (one review build) and every path row asks.
 */
export function sectionRefreshState(state: SectionRefreshInput, now: Date): SectionRefreshState {
  if (!enabled) return OPEN;
  const minute = Math.floor(now.getTime() / 60_000);
  if (memo && memo.minute === minute && sameInput(memo.input, state)) return memo.value;
  const value = compute(state, now);
  memo = { input: { steps: state.steps, path: state.path, cards: state.cards, lessonProgress: state.lessonProgress, sectionRefreshes: state.sectionRefreshes }, minute, value };
  return value;
}

function compute(state: SectionRefreshInput, now: Date): SectionRefreshState {
  const { steps, path, cards, lessonProgress, sectionRefreshes } = state;
  const refreshed = new Set(Object.keys(sectionRefreshes));
  const boundary = sectionBoundary(steps, path.nextIndex, sectionOfUnit);
  if (!boundary || refreshed.has(boundary.stepId)) return OPEN;
  // Unused items a review can test (`reviewStatesOf` leaves out frames, grammar items and chunks with a blank), and
  // among those, the ones an exercise can be built for: a boundary with none of them opens at once.
  const unused = unusedItems(reviewStatesOf(cards), now, {
    lessonCompletedAt: Object.values(lessonProgress).map((p) => p.completedAt),
    importanceOf: importanceOfId,
  });
  // A word inside an unused chunk is refreshed by the chunk's exercise (ADR 0037 §4).
  const items = foldRiderIds(cards, reviewableOf(state, cards, unused.map((s) => s.itemId), now));
  const gate = sectionRefreshGate({ steps, nextIndex: path.nextIndex, sectionOf: sectionOfUnit, refreshed, count: items.length });
  return gate.kind === 'open' ? OPEN : { gate, items };
}

/**
 * The ids of the items the section refresh has to test, most worth refreshing first (ADR 0009 §3); empty while the
 * gate is open (middle of a section, refresh already finished, or nothing to refresh).
 */
export function sectionRefreshItems(state: SectionRefreshInput, now: Date): string[] {
  return sectionRefreshState(state, now).items;
}
