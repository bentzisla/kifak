import { describe, expect, it } from 'vitest';

import {
  continueAction,
  continueLabel,
  doneReviewSteps,
  isReviewStepSlot,
  REVIEW_STEP_MIN_ITEMS,
  REVIEW_STEP_MIN_PRESSURE,
  reviewStepGate,
  stepOpens,
  unitOfReviewStepId,
  type PathStep,
} from './index';

/* Review steps inside a unit (ADR 0019 §2): computed, capped, and gone when the queue is light. */

const lesson = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
const checkpoint = (unitId: string): PathStep => ({ kind: 'checkpoint', unitId });
// u01: five lessons + checkpoint (indices 0-5), u02: two lessons (6-7).
const steps: PathStep[] = [
  lesson('u01.l1'),
  lesson('u01.l2'),
  lesson('u01.l3'),
  lesson('u01.l4'),
  lesson('u01.l5'),
  checkpoint('u01'),
  lesson('u02.l1'),
  lesson('u02.l2'),
];
const heavy = { pressure: REVIEW_STEP_MIN_PRESSURE, count: REVIEW_STEP_MIN_ITEMS };
const gate = (nextIndex: number, reviewed: string[] = [], load: { pressure: number; count: number } = heavy) =>
  reviewStepGate({ steps, nextIndex, reviewed: new Set(reviewed), ...load });

describe('isReviewStepSlot', () => {
  it('is a lesson followed by a lesson of the same unit', () => {
    expect([0, 1, 2, 3].map((i) => isReviewStepSlot(steps, i))).toEqual([true, true, true, true]);
  });
  it('is never before a checkpoint, across units, or at the end of the path', () => {
    expect(isReviewStepSlot(steps, 4)).toBe(false); // u01.l5 -> checkpoint
    expect(isReviewStepSlot(steps, 5)).toBe(false); // checkpoint -> u02.l1
    expect(isReviewStepSlot(steps, 7)).toBe(false); // last step
    expect(isReviewStepSlot(steps, -1)).toBe(false);
  });
});

describe('reviewStepGate', () => {
  it('stands after a lesson inside a unit while the queue is heavy', () => {
    expect(gate(1)).toEqual({ kind: 'review', unitId: 'u01', stepId: 'lesson:u01.l1', count: REVIEW_STEP_MIN_ITEMS });
  });
  it('disappears when the pressure or the reviewable count falls below the threshold', () => {
    expect(gate(1, [], { pressure: REVIEW_STEP_MIN_PRESSURE - 0.5, count: 40 })).toEqual({ kind: 'open' });
    expect(gate(1, [], { pressure: 60, count: REVIEW_STEP_MIN_ITEMS - 1 })).toEqual({ kind: 'open' });
  });
  it('never stands before the first step, before a checkpoint or at a unit boundary', () => {
    expect(gate(0)).toEqual({ kind: 'open' });
    expect(gate(5)).toEqual({ kind: 'open' }); // after u01.l5, the checkpoint is next
    expect(gate(6)).toEqual({ kind: 'open' }); // after the checkpoint, the next unit starts
    expect(gate(8)).toEqual({ kind: 'open' }); // path finished
  });
  it('is open once the review after that lesson was finished', () => {
    expect(gate(1, ['lesson:u01.l1'])).toEqual({ kind: 'open' });
  });
  it('keeps two review steps of a unit at least two lessons apart', () => {
    expect(gate(2, ['lesson:u01.l1'])).toEqual({ kind: 'open' });
    expect(gate(3, ['lesson:u01.l1'])).toMatchObject({ kind: 'review', stepId: 'lesson:u01.l3' });
  });
  it('allows at most two per unit', () => {
    expect(gate(4, ['lesson:u01.l1'])).toMatchObject({ kind: 'review', stepId: 'lesson:u01.l4' });
    expect(gate(4, ['lesson:u01.l1', 'lesson:u01.l2'])).toEqual({ kind: 'open' });
  });
  it('does not count a section refresh (recorded on a unit end) or another unit', () => {
    expect(gate(7, ['checkpoint:u01', 'lesson:u01.l1', 'lesson:u01.l3'])).toMatchObject({ kind: 'review', unitId: 'u02' });
  });
});

describe('doneReviewSteps', () => {
  it('lists the slots whose review was finished, never a unit end', () => {
    expect(doneReviewSteps(steps, new Set(['lesson:u01.l2', 'lesson:u01.l5', 'checkpoint:u01']))).toEqual([1]);
  });
});

describe('Continue with a review step', () => {
  const review = gate(1);
  it('starts the review step before the next lesson', () => {
    expect(continueAction({ path: steps, state: { nextIndex: 1 }, reviewStep: review })).toEqual({
      kind: 'review',
      unitId: 'u01',
      stepId: 'lesson:u01.l1',
      count: REVIEW_STEP_MIN_ITEMS,
    });
    expect(continueAction({ path: steps, state: { nextIndex: 1 }, reviewStep: { kind: 'open' } })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
  });
  it('lets a closed section refresh go first', () => {
    const refresh = { kind: 'refresh' as const, sectionId: 1, stepId: 'checkpoint:u01', count: 3, endOfPath: false };
    expect(continueAction({ path: steps, state: { nextIndex: 1 }, sectionRefresh: refresh, reviewStep: review }).kind).toBe('refresh');
  });
  it('labels it in words', () => {
    expect(continueLabel({ kind: 'review', unitId: 'u01', stepId: 'lesson:u01.l1', count: 12 })?.detail).toBe('12 מילים לרענון');
    expect(continueLabel({ kind: 'review', unitId: 'u01', stepId: 'lesson:u01.l1', count: 1 })?.detail).toBe('מילה אחת לרענון');
  });
  it('locks the current step while it stands, and never a replay', () => {
    expect(stepOpens({ kind: 'open' }, 1, 1, review)).toBe(false);
    expect(stepOpens({ kind: 'open' }, 1, 1, { kind: 'open' })).toBe(true);
    expect(stepOpens({ kind: 'open' }, 0, 1, review)).toBe(true);
  });
  it('names the unit of its record', () => {
    expect(unitOfReviewStepId('lesson:u05.l3')).toBe('u05');
    expect(unitOfReviewStepId('checkpoint:u05')).toBeUndefined();
  });
});
