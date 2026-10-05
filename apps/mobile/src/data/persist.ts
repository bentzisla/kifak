/*
 * How a finished session reaches the database (ADR 0007 §3, plan WP A-03b; ADR 0008 for the XP and the challenge
 * state). Platform-free: everything goes through `ProgressRepo`, so the tests run it against the in-memory web repo.
 *
 * Every finished session is written in ONE `repo.transaction`: the caches that drive the UI (`xp_log`,
 * `lesson_progress`, `streak`, `item_state`, `path`) AND the immutable event (the sync source of truth) AND the
 * completed step AND, for a lesson, the challenge state and the latency history. Either all of it lands or none of it does.
 */
import {
  applySkillOutcomes,
  checkpointXp,
  derivePath,
  deriveCompletedSteps,
  lessonXpV2,
  newCard,
  passesCheckpoint,
  review,
  reviewXpV2,
  stepIdOf,
  type BaselineEvent,
  type CardJson,
  type ChallengeMode,
  type ChallengeState,
  type CheckpointResult,
  type ImportanceOf,
  type LatencySample,
  type LocalDay,
  type PathStep,
  type SessionEvent,
  type SessionSummary,
  type StreakState,
} from '@app/core';

import { baselineFromLegacy, hasLegacyData } from './baseline';
import { appendLatencyHistory, loadChallengeState, saveChallengeState } from './deviceState';
import { buildSessionEvent, type AppliedGrade } from './events';
import { importanceOfId } from './importance';
import type { ProgressRepo } from './types';

/** Replay rule (ADR 0008 §5): a lesson completed less than this long ago ... */
export const REPLAY_WINDOW_MS = 24 * 60 * 60 * 1000;
/** ... with at least this accuracy, replayed, earns the replay XP (`lessonXpV2`'s `replayOfRecentPerfect`). */
export const REPLAY_MIN_ACCURACY = 0.95;

export interface GradeOptions {
  /**
   * Reviews: skip items that have no card yet, so a review never starts tracking something the learner was not taught.
   * Lessons and checkpoints create cards as they go (except for warm-up-only items, see `SessionSummary.warmupItems`).
   */
  existingOnly?: boolean;
  /** The tier of an item (ADR 0008 §2): each card is scheduled towards its tier's target retention. Default: the course lexicon. */
  importanceOf?: ImportanceOf;
}

/**
 * Applies the session's FSRS grades. Returns the ones that were applied and the ids of the cards this created.
 *
 * - Each grade is `review(card, grade, now, { importance })`, so a tier-1 word is scheduled for 0.95 retention.
 * - `existingOnly` (reviews) skips items that have no card yet.
 * - Items only a warm-up exercise graded (`result.warmupItems`, ADR 0008 §3) are graded `existingOnly` too: a warm-up
 *   reviews things the learner already has, it never creates a card.
 */
export async function gradeItemsDetailed(
  r: ProgressRepo,
  result: SessionSummary,
  now: Date,
  { existingOnly = false, importanceOf = importanceOfId }: GradeOptions = {},
): Promise<{ applied: AppliedGrade[]; created: string[] }> {
  if (result.itemGrades.length === 0) return { applied: [], created: [] };
  const cards = await r.getCards([...new Set(result.itemGrades.map((g) => g.itemId))]);
  const warmupOnly = new Set(result.warmupItems ?? []);
  const grades = result.itemGrades.filter(({ itemId }) => cards[itemId] || !(existingOnly || warmupOnly.has(itemId)));
  const updates = grades.map(({ itemId, grade }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return { itemId, card: review(base, grade, now, { importance: importanceOf(itemId) }) };
  });
  if (updates.length > 0) await r.upsertCards(updates);
  return {
    applied: grades.map(({ itemId, grade }) => ({ itemId, grade })),
    created: [...new Set(grades.filter(({ itemId }) => !cards[itemId]).map(({ itemId }) => itemId))],
  };
}

/** `gradeItemsDetailed`, returning only the grades that were applied. */
export async function gradeItems(r: ProgressRepo, result: SessionSummary, now: Date, opts: GradeOptions = {}): Promise<AppliedGrade[]> {
  return (await gradeItemsDetailed(r, result, now, opts)).applied;
}

/** What a finished session was: a path lesson, a unit checkpoint, or a practice review (not on the path). */
export type SessionTarget = PathStep | { kind: 'review' };

/**
 * The checkpoint verdict of a summary: `finishSession` computes it for a checkpoint lesson (`summary.checkpoint`). A
 * summary without one (older callers) is judged by its accuracy, as the same first-try share the gate scores.
 */
export function checkpointOf(result: SessionSummary): CheckpointResult {
  return result.checkpoint ?? { score: result.accuracy, passed: passesCheckpoint(result.accuracy), assessed: true, missedItems: [] };
}

export interface SessionXpContext {
  /** Lessons: the step was already completed and played in the last 24 h with >= 95% (decided from the event log). */
  replayOfRecentPerfect?: boolean;
  /** Reviews: how many distinct items were graded. Default: the distinct items of `result.itemGrades`. */
  itemsReviewed?: number;
}

/**
 * XP v2 (ADR 0008 §5) a finished session earns. `result.xp` is not read: it is the v1 number `finishSession` still reports.
 *  - lesson: 10, +5 at 100%, +1 per first-try-correct production exercise (max +5); a replay of a recent perfect lesson earns 2;
 *  - checkpoint: 15 for a pass, 5 for a failed try (and for an unassessed pass, see `checkpointXp`);
 *  - review: `clamp(round(items reviewed x accuracy), 2, 20)`.
 */
export function sessionXp(target: SessionTarget, result: SessionSummary, ctx: SessionXpContext = {}): number {
  switch (target.kind) {
    case 'lesson':
      return lessonXpV2({
        accuracy: result.accuracy,
        productionFirstTryCorrect: result.productionFirstTryCorrect ?? 0,
        replayOfRecentPerfect: ctx.replayOfRecentPerfect ?? false,
      });
    case 'checkpoint': {
      const { passed, assessed } = checkpointOf(result);
      return checkpointXp(passed, assessed);
    }
    case 'review':
      return reviewXpV2({ itemsReviewed: ctx.itemsReviewed ?? new Set(result.itemGrades.map((g) => g.itemId)).size, accuracy: result.accuracy });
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
  /** `prefs.challenge`: 'gentle' pins the challenge levels to 0 while the accuracy windows keep filling. Default 'adaptive'. */
  challengeMode?: ChallengeMode;
  /** The tier of an item, for scheduling. Default: the course lexicon (`importanceOfId`). */
  importanceOf?: ImportanceOf;
};

export type SessionWritten = {
  event: SessionEvent;
  /** The path position after the session. */
  nextIndex: number;
  /** The XP appended to the log for this session. */
  xp: number;
  /** Distinct items this session graded `good` or `easy`. */
  strengthened: number;
  /** Cards this session created (items that had none). */
  newCards: number;
  /** Checkpoints only: the verdict the XP and the completion followed. */
  checkpoint?: CheckpointResult;
  /** Lessons only: the challenge state before and after folding the session's skill outcomes. */
  challenge?: { before: ChallengeState; after: ChallengeState };
  /** Lessons only, and only when the session had timings: the stored latency history after appending them. */
  latencyHistory?: LatencySample[];
};

/**
 * Writes one finished session, atomically.
 *
 * A path step counts as completed by this session when it is the next step (the frontier) or lies behind it (a replay,
 * or a lesson that a content update inserted before the learner). A step beyond the frontier is locked and never
 * completes by being played. Replays therefore never move the frontier, exactly as `completeStep` did with an index.
 * A checkpoint additionally has to be PASSED (`summary.checkpoint`, >= 70%): a failed try is logged and earns its XP
 * but completes nothing, so the path stays and the learner can retry without limit.
 *
 * XP is XP v2 (`sessionXp`). A lesson replay pays the replay XP when the step was already completed AND the log has a
 * session of that step in the last 24 h with >= 95% (`lastSessionFor`); this is decided before the session's own event
 * is written. A lesson also folds its skill outcomes into the stored challenge state and appends its answer times to the
 * latency history, in the same transaction.
 *
 * Returns the event, the path position after the session and what the learner earned. The legacy `path` row is still
 * written (lessons and checkpoints) so an older build reading it keeps working; nothing reads the index from it any more.
 */
export async function writeSession(r: ProgressRepo, w: SessionWrite): Promise<SessionWritten> {
  const { target, result, now, day } = w;
  const step: PathStep | undefined = target.kind === 'review' ? undefined : target;
  const stepId = step && stepIdOf(step);
  const checkpoint = target.kind === 'checkpoint' ? checkpointOf(result) : undefined;

  return r.transaction(async () => {
    const completed = new Set((await r.getCompletedSteps()).keys());
    const frontier = derivePath(completed, w.steps).nextIndex;
    const index = stepId === undefined ? -1 : w.steps.findIndex((s) => stepIdOf(s) === stepId);
    const completedStep = index >= 0 && index <= frontier && (checkpoint ? checkpoint.passed : true);

    // Decided before this session's own event exists, so it can never match itself.
    const replayOfRecentPerfect =
      target.kind === 'lesson' &&
      stepId !== undefined &&
      completed.has(stepId) &&
      (await r.lastSessionFor(stepId, { since: new Date(now.getTime() - REPLAY_WINDOW_MS), until: now, minAccuracy: REPLAY_MIN_ACCURACY })) !== undefined;

    // Grade first: a review's XP counts the items that were actually graded.
    const { applied, created } = await gradeItemsDetailed(r, result, now, {
      existingOnly: target.kind === 'review',
      ...(w.importanceOf ? { importanceOf: w.importanceOf } : {}),
    });
    const gradedIds = new Set(applied.map((a) => a.itemId));
    const xp = sessionXp(target, result, { replayOfRecentPerfect, itemsReviewed: gradedIds.size });

    if (target.kind === 'lesson') await r.recordLessonCompletion({ lessonId: target.lessonId, accuracy: result.accuracy, now });
    await r.appendXp({ amount: xp, source: target.kind === 'review' ? 'review' : 'lesson', localDay: day });
    await r.setStreak(w.streak);

    let challenge: SessionWritten['challenge'];
    let latencyHistory: SessionWritten['latencyHistory'];
    if (target.kind === 'lesson') {
      const outcomes = result.skillOutcomes ?? [];
      if (outcomes.length > 0) {
        const before = await loadChallengeState(r);
        const after = applySkillOutcomes(before, outcomes, w.challengeMode ?? 'adaptive');
        await saveChallengeState(r, after);
        challenge = { before, after };
      }
      if (result.latencies && result.latencies.length > 0) latencyHistory = await appendLatencyHistory(r, result.latencies);
    }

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
    return {
      event,
      nextIndex,
      xp,
      strengthened: new Set(applied.filter((a) => a.grade === 'good' || a.grade === 'easy').map((a) => a.itemId)).size,
      newCards: created.length,
      ...(checkpoint ? { checkpoint } : {}),
      ...(challenge ? { challenge } : {}),
      ...(latencyHistory ? { latencyHistory } : {}),
    };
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
