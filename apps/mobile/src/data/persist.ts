/*
 * How a finished session reaches the database (ADR 0007 §3, plan WP A-03b). Platform-free: everything goes through
 * `ProgressRepo`, so the tests run it against the in-memory web repo.
 *
 * Every finished session is written in ONE `repo.transaction`: the caches that drive the UI (`xp_log`,
 * `lesson_progress`, `streak`, `item_state`, `path`) AND the immutable event (the sync source of truth) AND the
 * completed step. Either all of it lands or none of it does.
 */
import {
  derivePath,
  deriveCompletedSteps,
  lessonXp,
  newCard,
  review,
  reviewXp,
  stepIdOf,
  type BaselineEvent,
  type CardJson,
  type LocalDay,
  type PathStep,
  type SessionEvent,
  type SessionSummary,
  type StreakState,
} from '@app/core';

import { baselineFromLegacy, hasLegacyData } from './baseline';
import { buildSessionEvent, type AppliedGrade } from './events';
import type { ProgressRepo } from './types';

/**
 * Applies the session's FSRS grades and returns the ones that were applied. `existingOnly` (reviews) skips items that
 * have no card yet, so a review never starts tracking something the learner was not taught; lessons and checkpoints
 * create cards as they go.
 */
export async function gradeItems(
  r: ProgressRepo,
  result: SessionSummary,
  now: Date,
  { existingOnly = false }: { existingOnly?: boolean } = {},
): Promise<AppliedGrade[]> {
  if (result.itemGrades.length === 0) return [];
  const cards = await r.getCards([...new Set(result.itemGrades.map((g) => g.itemId))]);
  const grades = existingOnly ? result.itemGrades.filter(({ itemId }) => cards[itemId]) : result.itemGrades;
  const updates = grades.map(({ itemId, grade }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return { itemId, card: review(base, grade, now) };
  });
  if (updates.length > 0) await r.upsertCards(updates);
  return grades.map(({ itemId, grade }) => ({ itemId, grade }));
}

/** What a finished session was: a path lesson, a unit checkpoint, or a practice review (not on the path). */
export type SessionTarget = PathStep | { kind: 'review' };

/** XP a finished session earns: what the lesson summary says, a checkpoint's accuracy XP (no speaking bonus), or a flat review XP. */
export function sessionXp(target: SessionTarget, result: SessionSummary): number {
  switch (target.kind) {
    case 'lesson':
      return result.xp;
    case 'checkpoint':
      return lessonXp({ accuracy: result.accuracy, speakCount: 0 });
    case 'review':
      return reviewXp();
  }
}

export type SessionWrite = {
  target: SessionTarget;
  result: SessionSummary;
  /** When the session finished. */
  now: Date;
  day: LocalDay;
  /** A new UUIDv7 for the event (`newId()`). */
  eventId: string;
  /** The streak after this session (`recordActivity`). */
  streak: StreakState;
  /** The path the learner is on. */
  steps: readonly PathStep[];
  includeSection0: boolean;
};

/**
 * Writes one finished session, atomically.
 *
 * A path step counts as completed by this session when it is the next step (the frontier) or lies behind it (a replay,
 * or a lesson that a content update inserted before the learner). A step beyond the frontier is locked and never
 * completes by being played. Replays therefore never move the frontier, exactly as `completeStep` did with an index.
 *
 * Returns the event and the path position after the session. The legacy `path` row is still written (lessons and
 * checkpoints) so an older build reading it keeps working; nothing reads the index from it any more.
 */
export async function writeSession(r: ProgressRepo, w: SessionWrite): Promise<{ event: SessionEvent; nextIndex: number }> {
  const { target, result, now, day } = w;
  const step: PathStep | undefined = target.kind === 'review' ? undefined : target;
  const stepId = step && stepIdOf(step);
  const xp = sessionXp(target, result);

  return r.transaction(async () => {
    const completed = new Set((await r.getCompletedSteps()).keys());
    const frontier = derivePath(completed, w.steps).nextIndex;
    const index = stepId === undefined ? -1 : w.steps.findIndex((s) => stepIdOf(s) === stepId);
    const completedStep = index >= 0 && index <= frontier;

    if (target.kind === 'lesson') await r.recordLessonCompletion({ lessonId: target.lessonId, accuracy: result.accuracy, now });
    await r.appendXp({ amount: xp, source: target.kind === 'review' ? 'review' : 'lesson', localDay: day });
    await r.setStreak(w.streak);
    const applied = await gradeItems(r, result, now, { existingOnly: target.kind === 'review' });

    const event = buildSessionEvent({
      id: w.eventId,
      now,
      sessionKind: target.kind,
      stepId,
      completedStep,
      localDay: day,
      xp,
      accuracy: result.accuracy,
      applied,
      newItems: result.newItemsLearned,
    });
    await r.appendEvent(event);

    if (completedStep && stepId !== undefined) {
      await r.upsertCompletedStep(stepId, event.createdAt, event.accuracy);
      completed.add(stepId);
    }
    const { nextIndex } = derivePath(completed, w.steps);
    if (target.kind !== 'review') await r.setPath({ nextIndex, includeSection0: w.includeSection0 });
    return { event, nextIndex };
  });
}

/** Before any real day: `xpByDay(ALL_DAYS)` returns the whole `xp_log`. */
const ALL_DAYS = '0000-01-01';

/**
 * Writes the one-time `baseline` event of an install that predates the event log, together with its completed steps
 * (from `path.nextIndex`, the last time that index is read). Idempotent and safe to call on every start:
 *  - any stored event means the log is already authoritative, so nothing is written. This also stops a fresh install
 *    (whose first lesson fills the legacy tables AND the log) from baselining its own events a second time;
 *  - a fresh install with no progress writes nothing either.
 * `dropped` lists values left out because the server would have rejected them (see `baselineFromLegacy`).
 */
export async function ensureBaseline(
  r: ProgressRepo,
  steps: readonly PathStep[],
  now: Date,
  newEventId: () => string,
): Promise<{ written: boolean; dropped: string[] }> {
  return r.transaction(async () => {
    if ((await r.countEvents()) > 0) return { written: false, dropped: [] };
    const [cards, xpByDay, lessonProgress, streak, path] = await Promise.all([
      r.getCards(),
      r.xpByDay(ALL_DAYS),
      r.getLessonProgress(),
      r.getStreak(),
      r.getPath(),
    ]);
    const legacy = { cards, xpByDay, lessonProgress, streak, nextIndex: path.nextIndex };
    if (!hasLegacyData(legacy)) return { written: false, dropped: [] };

    const { fields, dropped } = baselineFromLegacy(legacy, steps);
    const event: BaselineEvent = { id: newEventId(), type: 'baseline', createdAt: now.toISOString(), ...fields };
    await r.appendEvent(event);
    // The same derivation every device runs, so the cache matches what a sync would rebuild.
    for (const [stepId, c] of deriveCompletedSteps([event])) await r.upsertCompletedStep(stepId, c.completedAt, c.bestAccuracy);
    return { written: true, dropped };
  });
}

/** Where the guided path stands: the frontier of the completed steps, from step ids, never from a stored index. */
export async function loadNextIndex(r: ProgressRepo, steps: readonly PathStep[]): Promise<number> {
  return derivePath(new Set((await r.getCompletedSteps()).keys()), steps).nextIndex;
}
