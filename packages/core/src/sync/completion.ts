import type { PathStep } from '../progress/path';
import { canonicalEvents, compareIso, compareText } from './order';
import { parseStepId, stepIdOf } from './stepId';
import type { BaselineEvent, StepId, SyncEvent } from './types';

export type StepCompletion = { completedAt: string; bestAccuracy: number };
export type LessonBest = { bestAccuracy: number; completedAt: string };

/** Earliest `completedAt`, highest accuracy: the merge rule for both completions and lesson bests. */
function fold(acc: Map<string, StepCompletion>, key: string, completedAt: string, bestAccuracy: number): void {
  const cur = acc.get(key);
  acc.set(
    key,
    cur
      ? {
          completedAt: compareIso(completedAt, cur.completedAt) < 0 ? completedAt : cur.completedAt,
          bestAccuracy: Math.max(cur.bestAccuracy, bestAccuracy),
        }
      : { completedAt, bestAccuracy },
  );
}

function sortedByKey<V>(map: Map<string, V>): [string, V][] {
  return [...map].sort(([a], [b]) => compareText(a, b));
}

/** Best accuracy a baseline recorded for the lesson behind `stepId`; 0 when it recorded none (or the step is no lesson). */
function baselineBest(b: BaselineEvent, stepId: StepId): number {
  const parsed = parseStepId(stepId);
  if (parsed?.kind !== 'lesson' || !b.lessonBest || !Object.hasOwn(b.lessonBest, parsed.lessonId)) return 0;
  const best = b.lessonBest[parsed.lessonId]?.bestAccuracy;
  return typeof best === 'number' && Number.isFinite(best) ? best : 0;
}

/**
 * Every completed step, with when it was first completed and its best accuracy.
 *
 * Union of the `completedSteps` of all baselines (`completedAt` = the baseline's `createdAt`, `bestAccuracy` from its
 * `lessonBest` when present, else 0) and of the sessions with `completedStep: true` and a `stepId`
 * (`completedAt` = the session's `createdAt`). Duplicates merge to the earliest `completedAt` and the highest accuracy.
 * Step ids of kinds this app does not know are kept: only `derivePath` decides which ones matter.
 * The map is built in key order, so iteration order is the same on every device.
 */
export function deriveCompletedSteps(events: readonly SyncEvent[]): Map<StepId, StepCompletion> {
  const acc = new Map<StepId, StepCompletion>();
  for (const e of canonicalEvents(events)) {
    if (e.type === 'baseline') {
      for (const stepId of e.completedSteps) fold(acc, stepId, e.createdAt, baselineBest(e, stepId));
    } else if (e.type === 'session' && e.completedStep && e.stepId) {
      fold(acc, e.stepId, e.createdAt, e.accuracy);
    }
  }
  return new Map(sortedByKey(acc));
}

/**
 * Best accuracy per lesson id (`'u01.l1'`), covering replays: every session whose `stepId` is a lesson counts,
 * whether or not it completed the step, plus the `lessonBest` of every baseline. A review is never a play of a
 * lesson, even when it carries a step id (a section refresh, `deriveSectionRefreshes`).
 * `completedAt` is the earliest time any of those plays finished, so it can precede the step's own completion
 * time in `deriveCompletedSteps` when an earlier play fell short of completing it.
 */
export function deriveLessonBest(events: readonly SyncEvent[]): Record<string, LessonBest> {
  const acc = new Map<string, StepCompletion>();
  for (const e of canonicalEvents(events)) {
    if (e.type === 'baseline') {
      for (const [lessonId, v] of Object.entries(e.lessonBest ?? {})) fold(acc, lessonId, v.completedAt, v.bestAccuracy);
    } else if (e.type === 'session' && e.stepId && e.sessionKind !== 'review') {
      const parsed = parseStepId(e.stepId);
      if (parsed?.kind === 'lesson') fold(acc, parsed.lessonId, e.createdAt, e.accuracy);
    }
  }
  return Object.fromEntries(
    sortedByKey(acc).map(([lessonId, v]) => [lessonId, { bestAccuracy: v.bestAccuracy, completedAt: v.completedAt }]),
  );
}

/**
 * The section refreshes that were finished (ADR 0009 §3): a `review` session that carries a `stepId` is the refresh
 * of the section that ends with that step, played to the end (an abandoned refresh writes no event). Keyed by that
 * step id, with the earliest time it was finished. `completedStep` is always false on such a session: the refresh is
 * not a path step, and an older client reads the event as a plain review.
 * The map is built in key order, so iteration order is the same on every device.
 */
export function deriveSectionRefreshes(events: readonly SyncEvent[]): Map<StepId, string> {
  const acc = new Map<StepId, string>();
  for (const e of canonicalEvents(events)) {
    if (e.type !== 'session' || e.sessionKind !== 'review' || !e.stepId) continue;
    const cur = acc.get(e.stepId);
    if (cur === undefined || compareIso(e.createdAt, cur) < 0) acc.set(e.stepId, e.createdAt);
  }
  return new Map(sortedByKey(acc));
}

/**
 * Where the guided path stands, from the set of completed step ids (frontier rule, ADR 0007 §3).
 *
 * `f` = the highest index whose step is completed (-1 when none). `nextIndex = f + 1` (equal to `steps.length` once
 * the path is finished) and fits `PathState` / `continueAction` directly. `newBefore` lists indices below `f` that
 * are NOT completed: lessons a content update inserted behind the learner. They are shown as "new" and never block.
 * Because completion is stored as step ids, inserting content before the frontier cannot move the learner.
 */
export function derivePath(
  completed: ReadonlySet<StepId>,
  steps: readonly PathStep[],
): { nextIndex: number; newBefore: number[] } {
  let frontier = -1;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (completed.has(stepIdOf(steps[i]!))) {
      frontier = i;
      break;
    }
  }
  const newBefore: number[] = [];
  for (let i = 0; i < frontier; i++) if (!completed.has(stepIdOf(steps[i]!))) newBefore.push(i);
  return { nextIndex: frontier + 1, newBefore };
}

/**
 * The items whose intro card the learner has seen: the `newItems` of every session that showed them (a lesson played, or a
 * review that re-introduced them, ADR 0019 §4), and every card of a baseline (an install from before the event log). The
 * zero-XP `lesson` events a test-out writes for the lessons it completes (ADR 0008 §6) do NOT count: those lessons were
 * skipped, their intro cards never shown. A card outside this set is reviewed only after its intro card (and never warmed
 * up or used as a distractor), so no exercise tests an item the learner was never taught.
 */
export function deriveIntroduced(events: readonly SyncEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of canonicalEvents(events)) {
    if (e.type === 'baseline') {
      for (const id of Object.keys(e.cards)) out.add(id);
    } else if (e.type === 'session') {
      if (isTestOutCompletion(e)) continue;
      for (const id of e.newItems ?? []) out.add(id);
    }
  }
  return out;
}

/** A lesson completed by a test-out: written with no XP (a played lesson always earns some, ADR 0008 §5). */
export function isTestOutCompletion(e: Extract<SyncEvent, { type: 'session' }>): boolean {
  return e.sessionKind === 'lesson' && e.completedStep && e.xp === 0;
}
