import { stepIdOf } from '../sync/stepId';
import type { StepId } from '../sync/types';
import type { PathStep } from './path';

/*
 * The section refresh gate (ADR 0009 §3, amended 2026-10-10): at the end of a section the learner refreshes the items
 * they have not used for a while, and the next section does not open until a refresh session for that section has
 * been played to the end. Pure: the app passes in the path, the position, which section each unit belongs to, the
 * refreshes already finished and how many items there are to refresh; every caller (Continue, the path rows, the
 * routes) asks the same function.
 */

/** The section a unit belongs to (`course.sections[].units`), or undefined for a unit the course does not list. */
export type SectionOf = (unitId: string) => number | undefined;

/** The unit a path step belongs to: `u05.l3` -> `u05`, a checkpoint -> its unit. */
export function unitIdOfStep(step: PathStep): string {
  return step.kind === 'lesson' ? step.lessonId.split('.')[0]! : step.unitId;
}

/**
 * The boundary the learner stands on: the section whose last step they just completed, when the next step opens a new
 * section (or the path is finished). A finished refresh is recorded against `stepId`, the step that ends the section,
 * so the record is a plain step id the event log already carries and content renumbering cannot move it.
 */
export type SectionBoundary = { sectionId: number; stepId: StepId; endOfPath: boolean };

/** Undefined in the middle of a section and before the first step. */
export function sectionBoundary(steps: readonly PathStep[], nextIndex: number, sectionOf: SectionOf): SectionBoundary | undefined {
  const prev = steps[nextIndex - 1];
  if (!prev) return undefined;
  const sectionId = sectionOf(unitIdOfStep(prev));
  if (sectionId === undefined) return undefined;
  const next = steps[nextIndex];
  if (next && sectionOf(unitIdOfStep(next)) === sectionId) return undefined;
  return { sectionId, stepId: stepIdOf(prev), endOfPath: !next };
}

/** `open`: the next step may start. `refresh`: a refresh of `count` items has to be finished first. */
export type SectionRefreshGate =
  | { kind: 'open' }
  | { kind: 'refresh'; sectionId: number; stepId: StepId; count: number; endOfPath: boolean };

export interface SectionRefreshGateInput {
  steps: readonly PathStep[];
  nextIndex: number;
  sectionOf: SectionOf;
  /** Step ids (the last step of each section) whose refresh was finished (`deriveSectionRefreshes`). */
  refreshed: ReadonlySet<StepId>;
  /** How many unused items a refresh could test right now (reviewable, with an exercise that can be built). */
  count: number;
}

/**
 * The gate is closed only on a boundary whose refresh was not finished yet AND while there is something to refresh.
 * A learner who already stands inside a later section is never on a boundary, so an older install is not sent back;
 * a boundary with nothing to refresh (every item recently used, or no exercise for any of them) opens at once.
 */
export function sectionRefreshGate(input: SectionRefreshGateInput): SectionRefreshGate {
  const boundary = sectionBoundary(input.steps, input.nextIndex, input.sectionOf);
  if (!boundary || input.refreshed.has(boundary.stepId) || input.count <= 0) return { kind: 'open' };
  return { kind: 'refresh', sectionId: boundary.sectionId, stepId: boundary.stepId, count: input.count, endOfPath: boundary.endOfPath };
}

/**
 * Whether the step at `index` may be played: a finished step always (replays never cross the gate), a locked step
 * never, and the current step only while the gate is open.
 */
export function stepOpens(gate: SectionRefreshGate, index: number, nextIndex: number): boolean {
  if (index < nextIndex) return true;
  if (index > nextIndex) return false;
  return gate.kind === 'open';
}
