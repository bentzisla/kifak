/*
 * The display-only numbers the client sends with every sync for the friends view (`ClientStats` of the protocol): the
 * server cannot derive them, they need the FSRS cards and the course path. PURE: today comes in as an argument.
 */
import { addLocalDays, stepIdOf, weekdaySun0, type LocalDay, type PathStep, type StepId, type SyncEvent } from '@app/core';
import { StepId as StepIdSchema, type ClientStats } from '@app/sync-protocol';

import type { ProgressRepo } from '../types';

export type ClientStatsInput = {
  /** Items with an FSRS card: the learned items. */
  cardsCount: number;
  /** The event log, or any part of it that covers the current week: only this week's sessions are read. */
  events: readonly SyncEvent[];
  /** The learner's guided path, in order. */
  steps: readonly PathStep[];
  /** The completed steps (`getCompletedSteps()` or a set of ids). */
  completed: { has(stepId: StepId): boolean };
  /** The learner's local day. */
  today: LocalDay;
};

const clamp = (n: number, max: number): number => (Number.isFinite(n) ? Math.min(max, Math.max(0, Math.trunc(n))) : 0);

/** The Sunday that starts the (Israeli) week of `day`. */
export function weekStartOf(day: LocalDay): LocalDay {
  return addLocalDays(day, -weekdaySun0(day));
}

/**
 * - `learnedItems`: `cardsCount`.
 * - `strengthenedWeek`: distinct items graded good or easy in a session whose local day is in the current week
 *   (Sunday to Saturday, the week of `today`).
 * - `currentStepId`: the furthest completed step of `steps` (the frontier of the guided path), or null when none is.
 * - `completedLessons`: the lesson steps of `steps` that are completed.
 */
export function computeClientStats(input: ClientStatsInput): ClientStats {
  const first = weekStartOf(input.today);
  const last = addLocalDays(first, 6);
  const strengthened = new Set<string>();
  for (const e of input.events) {
    if (e.type !== 'session' || e.localDay < first || e.localDay > last) continue;
    for (const r of e.reviews) if (r.grade === 'good' || r.grade === 'easy') strengthened.add(r.itemId);
  }

  let currentStepId: StepId | null = null;
  let completedLessons = 0;
  for (const step of input.steps) {
    const id = stepIdOf(step);
    if (!input.completed.has(id)) continue;
    if (step.kind === 'lesson') completedLessons += 1;
    // `steps` is in path order, so the last completed one is the furthest.
    currentStepId = id;
  }

  return {
    learnedItems: clamp(input.cardsCount, 100_000),
    strengthenedWeek: clamp(strengthened.size, 100_000),
    // A step id the protocol would not accept is left out rather than failing every sync.
    currentStepId: currentStepId !== null && StepIdSchema.safeParse(currentStepId).success ? currentStepId : null,
    completedLessons: clamp(completedLessons, 10_000),
  };
}

/**
 * `computeClientStats` from the repo. It lists every session event (the repo cannot filter by day), so it costs one
 * pass over the log: call it when a sync is about to start, not on every render.
 */
export async function loadClientStats(repo: ProgressRepo, steps: readonly PathStep[], today: LocalDay): Promise<ClientStats> {
  const [cardsCount, events, completed] = await Promise.all([
    repo.countCards(),
    repo.listEvents({ types: ['session'] }),
    repo.getCompletedSteps(),
  ]);
  return computeClientStats({ cardsCount, events, steps, completed, today });
}
