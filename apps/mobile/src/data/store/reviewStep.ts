import { dueToReview, rankByPriority, reviewPressure, reviewStepGate, type ReviewStepGate } from '@app/core';

import { lexicon } from '../content';
import { importanceOfId } from '../importance';
import { reviewStatesOf } from '../reviewable';
import { foldRiderIds, reviewableOf } from './buildReview';
import type { AppState } from './types';

/*
 * Review steps inside a unit (ADR 0019 §2): while the learner's review queue is heavy, one or two "חזרה" steps stand
 * between two lessons of a unit, and they disappear when the queue is light again. The decision is core's
 * `reviewStepGate`; this file feeds it from the store: the review sessions already recorded (`sectionRefreshes`, which
 * holds every review event that carries a step id), the review pressure and how many due items a review can test.
 */

/** The web e2e harness plays the authored path only (`features/lesson/e2e.ts`): the root layout turns review steps off. */
let enabled = true;
export function setReviewStepsEnabled(value: boolean): void {
  enabled = value;
}

export type ReviewStepState = {
  gate: ReviewStepGate;
  /** While a review step stands: the due items it can test, most worth reviewing first (all of them, not just one session's 15). */
  items: string[];
};

export type ReviewStepInput = Pick<AppState, 'steps' | 'path' | 'cards' | 'lessonProgress' | 'sectionRefreshes'>;

const OPEN: ReviewStepState = { gate: { kind: 'open' }, items: [] };

let memo: { input: ReviewStepInput; minute: number; value: ReviewStepState } | undefined;
const sameInput = (a: ReviewStepInput, b: ReviewStepInput): boolean =>
  a.steps === b.steps && a.path.nextIndex === b.path.nextIndex && a.cards === b.cards && a.lessonProgress === b.lessonProgress && a.sectionRefreshes === b.sectionRefreshes;

/** The review step as it stands now, with the items to review. Remembered for the same store fields and minute (one review build). */
export function reviewStepState(state: ReviewStepInput, now: Date): ReviewStepState {
  if (!enabled) return OPEN;
  const minute = Math.floor(now.getTime() / 60_000);
  if (memo && memo.minute === minute && sameInput(memo.input, state)) return memo.value;
  const value = compute(state, now);
  memo = { input: { steps: state.steps, path: state.path, cards: state.cards, lessonProgress: state.lessonProgress, sectionRefreshes: state.sectionRefreshes }, minute, value };
  return value;
}

function compute(state: ReviewStepInput, now: Date): ReviewStepState {
  const { steps, path, cards, sectionRefreshes } = state;
  const reviewed = new Set(Object.keys(sectionRefreshes));
  // A word inside a due chunk rides in it (ADR 0037 §4): counted once, in the chunk.
  const due = dueToReview(reviewStatesOf(cards), now, lexicon);
  const pressure = reviewPressure(due, now, importanceOfId);
  // Position, cap and pressure first: the review build below is only paid for where a step could stand.
  const base = { steps, nextIndex: path.nextIndex, reviewed, pressure };
  if (reviewStepGate({ ...base, count: Number.MAX_SAFE_INTEGER }).kind === 'open') return OPEN;
  const ranked = rankByPriority(due, now, importanceOfId).map((s) => s.itemId);
  const items = foldRiderIds(cards, reviewableOf(state, cards, ranked, now));
  const gate = reviewStepGate({ ...base, count: items.length });
  return gate.kind === 'open' ? OPEN : { gate, items };
}
