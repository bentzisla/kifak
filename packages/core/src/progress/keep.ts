import { parseStepId } from '../sync/stepId';
import type { StepId } from '../sync/types';
import { unitIdOfLessonId, type PathStep } from './path';

/*
 * Keep-local policy of the downloaded content packs (ADR 0007 §4, docs/screens/offline-storage.md §5): which units the
 * device holds so the learner can play and review without a connection. Pure: the app feeds it the path, the
 * completed step ids and the frontier, and downloads whatever is on the list.
 */

/** How many units after the current one are fetched ahead. */
export const KEEP_LOOKAHEAD = 2;

/** Why a unit is kept. A unit that is current AND started is `current`; started AND ahead is `completed`. */
export type KeepReason = 'current' | 'completed' | 'next';

export interface KeepInput {
  /** The guided path, in course order. */
  steps: readonly PathStep[];
  /** Ids of the completed steps (`stepIdOf`): a unit with any completed step is kept, reviews need its exercises. */
  completed: ReadonlySet<StepId>;
  /** The frontier: index in `steps` of the step the learner plays next (`derivePath`). `steps.length` when finished. */
  nextIndex: number;
  /** Units after the current one to keep ahead. Default `KEEP_LOOKAHEAD` (2). */
  lookahead?: number;
  /** Units the learner deleted by hand: not kept, so they are not downloaded again. The current unit is exempt. */
  removedByUser?: ReadonlySet<string>;
}

export interface KeepEntry {
  unitId: string;
  reason: KeepReason;
}

/** The unit a path step belongs to. */
export function unitOfStep(step: PathStep): string | undefined {
  return step.kind === 'checkpoint' ? step.unitId : unitIdOfLessonId(step.lessonId);
}

/** Unit ids of the path in course order, each once. */
function unitsInOrder(steps: readonly PathStep[]): string[] {
  const seen = new Set<string>();
  for (const step of steps) {
    const id = unitOfStep(step);
    if (id !== undefined) seen.add(id);
  }
  return [...seen];
}

/** Units with a completed step: read from the step ids themselves, so a unit that is no longer on the path still counts. */
function completedUnits(completed: ReadonlySet<StepId>): Set<string> {
  const out = new Set<string>();
  for (const id of completed) {
    const parsed = parseStepId(id);
    if (!parsed) continue;
    const unit = parsed.kind === 'lesson' ? unitIdOfLessonId(parsed.lessonId) : parsed.unitId;
    if (unit !== undefined) out.add(unit);
  }
  return out;
}

/**
 * The units to keep on the device with the reason for each, in download priority order: the current unit, the next
 * `lookahead` units in path order, then the units with a completed step (in path order, units the path no longer
 * lists last, sorted). Each unit appears once.
 *
 *  - current: the unit of `steps[nextIndex]` (none once the path is finished);
 *  - next: the `lookahead` units that follow the current one in path order;
 *  - completed: every unit with a completed step.
 * Units in `removedByUser` are left out, except the current unit: the learner cannot be locked out of what they play.
 * Removing a unit does not pull the lookahead further: it is still "the next two", just not downloaded for now.
 */
export function keepPlan(input: KeepInput): KeepEntry[] {
  const { steps, completed, removedByUser } = input;
  const lookahead = Math.max(0, Math.floor(input.lookahead ?? KEEP_LOOKAHEAD));
  const order = unitsInOrder(steps);
  const started = completedUnits(completed);

  const nextStep = input.nextIndex >= 0 ? steps[input.nextIndex] : steps[0];
  const current = nextStep ? unitOfStep(nextStep) : undefined;
  const ahead: string[] = [];
  if (current !== undefined) {
    const at = order.indexOf(current);
    if (at >= 0) ahead.push(...order.slice(at + 1, at + 1 + lookahead));
  }

  const entries: KeepEntry[] = [];
  const seen = new Set<string>();
  const add = (unitId: string, reason: KeepReason) => {
    if (seen.has(unitId)) return;
    if (unitId !== current && removedByUser?.has(unitId)) return;
    seen.add(unitId);
    entries.push({ unitId, reason: unitId === current ? 'current' : started.has(unitId) ? 'completed' : reason });
  };

  if (current !== undefined) add(current, 'current');
  for (const unitId of ahead) add(unitId, 'next');
  for (const unitId of order) if (started.has(unitId)) add(unitId, 'completed');
  for (const unitId of [...started].sort()) add(unitId, 'completed');
  return entries;
}

/** `keepPlan(input)` without the reasons: unit ids in download priority order. */
export function unitsToKeep(input: KeepInput): string[] {
  return keepPlan(input).map((e) => e.unitId);
}

/**
 * The path with a stand-in step for every course unit that has no steps on it (its pack is not on the device, so
 * `buildPath` skipped it). `unitsToKeep` then sees the units the learner is about to reach: without them a learner
 * who finished the last unit on the device would have no "current" and no "next two" to download.
 *
 * `courseUnits` is the course order (`course.sections`). A unit that has steps keeps them. A unit without steps gets
 * one `checkpoint` step, which is never completed, but only when it comes after the first unit that has steps:
 * units before the path starts (section 0 has no content) are not part of it. Units on the path that the course does
 * not list are appended in their order.
 */
export function pathWithAbsentUnits(steps: readonly PathStep[], courseUnits: readonly string[]): PathStep[] {
  const byUnit = new Map<string, PathStep[]>();
  const unlisted: string[] = [];
  for (const step of steps) {
    const unit = unitOfStep(step);
    if (unit === undefined) continue;
    const list = byUnit.get(unit);
    if (list) list.push(step);
    else {
      byUnit.set(unit, [step]);
      if (!courseUnits.includes(unit)) unlisted.push(unit);
    }
  }
  const out: PathStep[] = [];
  let started = false;
  for (const unit of courseUnits) {
    const own = byUnit.get(unit);
    if (own) {
      started = true;
      out.push(...own);
    } else if (started) {
      out.push({ kind: 'checkpoint', unitId: unit });
    }
  }
  for (const unit of unlisted) out.push(...byUnit.get(unit)!);
  return out;
}
