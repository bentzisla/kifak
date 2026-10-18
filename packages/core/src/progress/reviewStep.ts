import { parseStepId, stepIdOf } from '../sync/stepId';
import type { StepId } from '../sync/types';
import { unitIdOfLessonId, unitOfStep, type PathStep } from './path';

/*
 * Review steps inside a unit (ADR 0019 §2): for a learner whose review queue is heavy, one or two "חזרה" steps stand
 * between two lessons of a unit, and they disappear again when the queue is light (a Practice-tab marathon, long
 * warm-ups). Nothing is stored about a step that has not been played: the step is computed from the path, the position,
 * the review sessions already recorded and the review pressure. A finished review step is a `review` session that
 * carries the `stepId` of the lesson it follows, the same record the section refresh uses (`deriveSectionRefreshes`).
 * Pure: the app passes everything in.
 */

/** A review step stands while the review pressure (`reviewPressure`, ADR 0008 §2) is at least this ... */
export const REVIEW_STEP_MIN_PRESSURE = 15;
/** ... and at least this many due items can be reviewed (an exercise can be built for them). */
export const REVIEW_STEP_MIN_ITEMS = 5;
/** At most this many review steps in one unit. */
export const REVIEW_STEPS_PER_UNIT = 2;
/** Two review steps of one unit are at least this many lessons apart. */
export const REVIEW_STEP_MIN_GAP = 2;

/** `open`: no review step stands here. `review`: one does, after the lesson `stepId`, with `count` due items. */
export type ReviewStepGate = { kind: 'open' } | { kind: 'review'; unitId: string; stepId: StepId; count: number };

export interface ReviewStepGateInput {
  steps: readonly PathStep[];
  nextIndex: number;
  /** Step ids carried by finished `review` sessions (`deriveSectionRefreshes(events).keys()`): section refreshes and review steps. */
  reviewed: ReadonlySet<StepId>;
  /** `reviewPressure(states, now, importanceOf)`. */
  pressure: number;
  /** How many due items a review could test right now (reviewable, with an exercise that can be built). */
  count: number;
}

/** True when the step at `index` is a lesson followed by another lesson of the same unit: the only place a review step can stand. */
export function isReviewStepSlot(steps: readonly PathStep[], index: number): boolean {
  const prev = steps[index];
  const next = steps[index + 1];
  if (prev?.kind !== 'lesson' || next?.kind !== 'lesson') return false;
  const unit = unitOfStep(prev);
  return unit !== undefined && unit === unitOfStep(next);
}

/**
 * The indices of the lessons a FINISHED review step follows, in path order: the slots (`isReviewStepSlot`) whose lesson's
 * step id is in `reviewed`. A section refresh is never recorded on a slot (it is keyed to a section's last step), so it
 * is never mistaken for a review step.
 */
export function doneReviewSteps(steps: readonly PathStep[], reviewed: ReadonlySet<StepId>): number[] {
  const out: number[] = [];
  steps.forEach((step, i) => {
    if (isReviewStepSlot(steps, i) && reviewed.has(stepIdOf(step))) out.push(i);
  });
  return out;
}

/**
 * Whether a review step stands between the lesson the learner just completed (`steps[nextIndex - 1]`) and the next one:
 *  - only on a slot (two lessons of one unit; never before a unit's first lesson or its checkpoint);
 *  - not when the review after that lesson was already finished;
 *  - at most `REVIEW_STEPS_PER_UNIT` finished ones in the unit, the last at least `REVIEW_STEP_MIN_GAP` lessons back;
 *  - only while `pressure >= REVIEW_STEP_MIN_PRESSURE` and `count >= REVIEW_STEP_MIN_ITEMS`.
 */
export function reviewStepGate(input: ReviewStepGateInput): ReviewStepGate {
  const { steps, nextIndex, reviewed } = input;
  const at = nextIndex - 1;
  if (!isReviewStepSlot(steps, at)) return { kind: 'open' };
  const prev = steps[at]!;
  const stepId = stepIdOf(prev);
  if (reviewed.has(stepId)) return { kind: 'open' };
  const unitId = unitOfStep(prev)!;
  const inUnit = doneReviewSteps(steps, reviewed).filter((i) => unitOfStep(steps[i]!) === unitId);
  if (inUnit.length >= REVIEW_STEPS_PER_UNIT) return { kind: 'open' };
  const last = inUnit[inUnit.length - 1];
  if (last !== undefined && at - last < REVIEW_STEP_MIN_GAP) return { kind: 'open' };
  if (!(input.pressure >= REVIEW_STEP_MIN_PRESSURE) || !(input.count >= REVIEW_STEP_MIN_ITEMS)) return { kind: 'open' };
  return { kind: 'review', unitId, stepId, count: input.count };
}

/** The unit of a review step's record (`'lesson:u05.l3'` -> `u05`), or undefined for any other step id. */
export function unitOfReviewStepId(stepId: StepId): string | undefined {
  const parsed = parseStepId(stepId);
  return parsed?.kind === 'lesson' ? unitIdOfLessonId(parsed.lessonId) : undefined;
}
