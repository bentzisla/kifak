/*
 * How a finished session reaches the database (ADR 0007 §3, plan WP A-03b; ADR 0008 for the XP and the challenge
 * state). Platform-free: everything goes through `ProgressRepo`, so the tests run it against the in-memory web repo.
 *
 * Every finished session is written in ONE `repo.transaction`: the caches that drive the UI (`xp_log`,
 * `lesson_progress`, `streak`, `item_state`, `path`) AND the immutable event (the sync source of truth) AND the
 * completed step AND, for a lesson, the challenge state and the latency history. Either all of it lands or none of it does.
 */
import type { CourseBundle } from '@app/content-schema';
import {
  applySkillOutcomes,
  checkpointXp,
  derivePath,
  deriveCompletedSteps,
  deriveSectionRefreshes,
  LESSON_TIMES_KEPT,
  lessonXpV2,
  lessonRunOf,
  newCard,
  passesCheckpoint,
  passesUnitTest,
  review, settleRecognitionGrade,
  reviewXpV2,
  stepIdOf,
  testOutCompletion,
  type BaselineEvent,
  type CardJson,
  type ChallengeMode,
  type ChallengeState,
  type CheckpointResult,
  type ImportanceOf,
  type LatencySample,
  type LessonRun,
  type LocalDay,
  type PathState,
  type PathStep,
  type SessionEvent,
  type SessionSummary,
  type StepId,
  type StreakState,
} from '@app/core';

import { baselineFromLegacy, hasLegacyData } from './baseline';
import { appendLatencyHistory, appendSpokenAnswers, loadChallengeState, saveChallengeState } from './deviceState';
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
  /** Items `existingOnly` still grades without a card: the ones the session introduced (`newItemsLearned`). */
  allowNew?: readonly string[];
  /** The tier of an item (ADR 0008 §2): each card is scheduled towards its tier's target retention. Default: the course lexicon. */
  importanceOf?: ImportanceOf;
  /**
   * Decision D10 (audit SRS-04): the session's local day and the device's day of an instant. With both, a card whose last
   * review was on this same local day is graded `sameDay` (only the first grade of a day counts), as the replay does.
   */
  day?: LocalDay;
  dayOf?: (at: Date) => LocalDay;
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
  { existingOnly = false, allowNew = [], importanceOf = importanceOfId, day, dayOf }: GradeOptions = {},
): Promise<{ applied: AppliedGrade[]; created: string[] }> {
  if (result.itemGrades.length === 0) return { applied: [], created: [] };
  const cards = await r.getCards([...new Set(result.itemGrades.map((g) => g.itemId))]);
  const warmupOnly = new Set(result.warmupItems ?? []);
  // ADR 0019 §3: a recognition-only `hard` is `good` for a card that does not exist yet or was never graded
  // (`settleRecognitionGrade`); on a reviewed card it stays `hard`, which `review` applies only when the card is due
  // (decision D10). Either way the grade keeps `recognitionOnly`: a settled `good` schedules the card as a `good` (live and in
  // `replayCard`, which reads the same entry), but it is still no recall, so the proven level never counts it (ADR 0027 §2;
  // since 1.10.74 a choice or a match right after the intro was written as a plain `good` and counted as proven).
  const grades = result.itemGrades
    .filter(({ itemId }) => cards[itemId] || (allowNew.includes(itemId) && !warmupOnly.has(itemId)) || !(existingOnly || warmupOnly.has(itemId)))
    .map((g) => ({ ...g, grade: settleRecognitionGrade(g.grade, g.recognitionOnly, cards[g.itemId]), recognitionOnly: g.recognitionOnly === true }));
  const sameDayAs = (card: CardJson | undefined): boolean =>
    day !== undefined && dayOf !== undefined && card?.last_review != null && dayOf(new Date(card.last_review)) === day;
  const updates = grades.map(({ itemId, grade, recognitionOnly }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return {
      itemId,
      card: review(base, grade, now, {
        importance: importanceOf(itemId),
        ...(recognitionOnly ? { recognitionOnly: true } : {}),
        ...(sameDayAs(cards[itemId]) ? { sameDay: true } : {}),
      }),
    };
  });
  if (updates.length > 0) await r.upsertCards(updates);
  return {
    applied: grades.map(({ itemId, grade, mistake, contrast, recognitionOnly, spoken }) => ({
      itemId,
      grade,
      ...(mistake ? { mistake } : {}),
      ...(contrast !== undefined ? { contrast } : {}),
      ...(recognitionOnly ? { recognitionOnly: true as const } : {}),
      ...(spoken && (grade === 'good' || grade === 'easy') ? { spoken: true as const } : {}),
    })),
    created: [...new Set(grades.filter(({ itemId }) => !cards[itemId]).map(({ itemId }) => itemId))],
  };
}

/** `gradeItemsDetailed`, returning only the grades that were applied. */
export async function gradeItems(r: ProgressRepo, result: SessionSummary, now: Date, opts: GradeOptions = {}): Promise<AppliedGrade[]> {
  return (await gradeItemsDetailed(r, result, now, opts)).applied;
}

/** `kv` key of the learner's last lesson plays (ADR 0008 §6): what `testOutOffer` reads. Device-local, per store. */
export const TESTOUT_RUNS_KEY = 'testout_runs';
/** The offer needs `TESTOUT_RUNS` (2) consecutive lessons; one more is kept so a tuning to 3 needs no migration. */
export const TESTOUT_RUNS_KEPT = 3;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function sanitizeRun(v: unknown): LessonRun | undefined {
  if (!isRecord(v) || typeof v.lessonId !== 'string' || v.lessonId.length === 0) return undefined;
  const { accuracy, graded, productionGraded } = v;
  if (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 1) return undefined;
  if (typeof graded !== 'number' || !Number.isFinite(graded) || graded < 0) return undefined;
  if (typeof productionGraded !== 'number' || !Number.isFinite(productionGraded) || productionGraded < 0) return undefined;
  return { lessonId: v.lessonId, accuracy, graded, productionGraded };
}

/** The stored runs (JSON text), oldest first, at most `TESTOUT_RUNS_KEPT`; a missing, corrupt or hand-edited value never throws, bad entries are dropped. */
export function parseLessonRuns(raw: string | null): LessonRun[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map(sanitizeRun).filter((x): x is LessonRun => x !== undefined).slice(-TESTOUT_RUNS_KEPT);
}

export async function loadLessonRuns(r: ProgressRepo): Promise<LessonRun[]> {
  return parseLessonRuns(await r.getKv(TESTOUT_RUNS_KEY));
}

/** Appends one lesson play to the stored runs, keeps the last `TESTOUT_RUNS_KEPT`, and returns them. */
async function appendLessonRun(r: ProgressRepo, run: LessonRun): Promise<LessonRun[]> {
  const next = [...(await loadLessonRuns(r)), run].slice(-TESTOUT_RUNS_KEPT);
  await r.setKv(TESTOUT_RUNS_KEY, JSON.stringify(next));
  return next;
}

/** `kv` key of the learner's last measured lesson times in seconds, oldest first (ADR 0029 §1). Device-local, per store. */
export const LESSON_SECONDS_KEY = 'lesson_seconds';

/** The stored lesson times; a missing, corrupt or hand-edited value never throws, bad entries are dropped. */
export function parseLessonSeconds(raw: string | null): number[] {
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0).slice(-LESSON_TIMES_KEPT);
}

export async function loadLessonSeconds(r: ProgressRepo): Promise<number[]> {
  return parseLessonSeconds(await r.getKv(LESSON_SECONDS_KEY));
}

async function appendLessonSeconds(r: ProgressRepo, seconds: number): Promise<number[]> {
  const next = [...(await loadLessonSeconds(r)), seconds].slice(-LESSON_TIMES_KEPT);
  await r.setKv(LESSON_SECONDS_KEY, JSON.stringify(next));
  return next;
}

/**
 * What a finished session was: a path lesson, a unit checkpoint, or a review (not on the path). A review that is the
 * section refresh (ADR 0009 §3) names the step that ends its section in `sectionRefreshOf`: the event then carries it
 * as its `stepId` (with `completedStep: false`), which is how `deriveSectionRefreshes` finds the refresh again on every
 * device. An older client reads such an event as a plain review.
 */
export type SessionTarget = PathStep | { kind: 'review'; sectionRefreshOf?: StepId };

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
 * XP v2 (ADR 0008 §5) a finished session earns. `result.xp` is not read: `finishSession` reports the same rules minus the replay rule.
 *  - lesson: 10, +5 at 100% without a hint (ADR 0020 §5), +1 per first-try-correct production exercise (max +5); a replay of a recent perfect lesson earns 2;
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
        hinted: result.hinted === true,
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
  /** The device's local day of an instant (`today`): a card already reviewed on `day` grades `sameDay` (decision D10). */
  dayOf?: (at: Date) => LocalDay;
  /**
   * Lessons only. `false`: the session grades, earns XP and counts as a play of the lesson but completes no path step:
   * a deep-lesson chapter that was not passed (ADR 0026 §4). Default true.
   */
  completes?: boolean;
  /**
   * ADR 0029 §1: the session's active time in seconds, pauses cut (`activeSecondsOf`). Written into the event; the
   * first play of a path lesson also appends it to the stored lesson times the level estimate averages (a replay is
   * faster and would pull the average down). Leave out when the session was not measured from its start.
   */
  activeSeconds?: number;
};

export type SessionWritten = {
  event: SessionEvent;
  /** The path position after the session. */
  nextIndex: number;
  /** Lessons behind `nextIndex` never completed (catch-up lessons, ADR 0023): `derivePath`'s `newBefore`. */
  newBefore: number[];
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
  /** Lessons only: the last lesson plays (this one included, oldest first) that the test-out offer reads. */
  lessonRuns?: LessonRun[];
  /** Only when this session added a lesson time: the stored times after appending it (ADR 0029 §1). */
  lessonSeconds?: number[];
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
 * A lesson also appends its run (accuracy, graded, production graded) to the last few the test-out offer reads, in the same
 * transaction.
 *
 * Returns the event, the path position after the session and what the learner earned. The legacy `path` row is still
 * written (lessons and checkpoints) so an older build reading it keeps working; nothing reads the index from it any more.
 */
export async function writeSession(r: ProgressRepo, w: SessionWrite): Promise<SessionWritten> {
  const { target, result, now, day } = w;
  const step: PathStep | undefined = target.kind === 'review' ? undefined : target;
  // A review completes nothing; a section refresh only records the step that ends its section.
  const stepId = step ? stepIdOf(step) : target.kind === 'review' ? target.sectionRefreshOf : undefined;
  const checkpoint = target.kind === 'checkpoint' ? checkpointOf(result) : undefined;

  return r.transaction(async () => {
    const completed = new Set((await r.getCompletedSteps()).keys());
    const frontier = derivePath(completed, w.steps).nextIndex;
    const index = step === undefined ? -1 : w.steps.findIndex((s) => stepIdOf(s) === stepId);
    const completedStep = index >= 0 && index <= frontier && (checkpoint ? checkpoint.passed : true) && w.completes !== false;
    const firstPlay = completedStep && stepId !== undefined && !completed.has(stepId);

    // Decided before this session's own event exists, so it can never match itself (nor a refresh anchored to the step).
    const replayOfRecentPerfect =
      target.kind === 'lesson' &&
      stepId !== undefined &&
      completed.has(stepId) &&
      (await r.lastSessionFor(stepId, { since: new Date(now.getTime() - REPLAY_WINDOW_MS), until: now, minAccuracy: REPLAY_MIN_ACCURACY, kind: 'lesson' })) !== undefined;

    // Grade first: a review's XP counts the items that were actually graded.
    const { applied, created } = await gradeItemsDetailed(r, result, now, {
      existingOnly: target.kind === 'review',
      // A review creates a card only for the items it introduces (a missed word, `withMissed`).
      ...(target.kind === 'review' ? { allowNew: result.newItemsLearned } : {}),
      day,
      ...(w.dayOf ? { dayOf: w.dayOf } : {}),
      ...(w.importanceOf ? { importanceOf: w.importanceOf } : {}),
    });
    const gradedIds = new Set(applied.map((a) => a.itemId));
    const xp = sessionXp(target, result, { replayOfRecentPerfect, itemsReviewed: gradedIds.size });

    if (target.kind === 'lesson') await r.recordLessonCompletion({ lessonId: target.lessonId, accuracy: result.accuracy, now });
    await r.appendXp({ amount: xp, source: target.kind === 'review' ? 'review' : 'lesson', localDay: day });
    await r.setStreak(w.streak);
    await appendSpokenAnswers(r, day, result.spokenAnswers);

    let challenge: SessionWritten['challenge'];
    let latencyHistory: SessionWritten['latencyHistory'];
    let lessonRuns: SessionWritten['lessonRuns'];
    if (target.kind === 'lesson') {
      // Only lessons count toward the "jump ahead" offer; reviews, checkpoints and unit tests never append (ADR 0008 §6).
      lessonRuns = await appendLessonRun(r, lessonRunOf(target.lessonId, result));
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
      activeSeconds: w.activeSeconds,
    });
    await r.appendEvent(event);
    const lessonSeconds =
      target.kind === 'lesson' && firstPlay && event.activeSeconds !== undefined ? await appendLessonSeconds(r, event.activeSeconds) : undefined;

    if (completedStep && stepId !== undefined) {
      await r.upsertCompletedStep(stepId, event.createdAt, event.accuracy);
      completed.add(stepId);
    }
    const { nextIndex, newBefore } = derivePath(completed, w.steps);
    if (target.kind !== 'review') await r.setPath({ nextIndex, includeSection0: w.includeSection0 });
    return {
      event,
      nextIndex,
      newBefore,
      xp,
      strengthened: new Set(applied.filter((a) => a.grade === 'good' || a.grade === 'easy').map((a) => a.itemId)).size,
      newCards: created.length,
      ...(checkpoint ? { checkpoint } : {}),
      ...(challenge ? { challenge } : {}),
      ...(latencyHistory ? { latencyHistory } : {}),
      ...(lessonRuns ? { lessonRuns } : {}),
      ...(lessonSeconds ? { lessonSeconds } : {}),
    };
  });
}

export type TestOutWrite = {
  /** `unittest`: the silent 12-exercise test (`buildUnitTest`). `checkpoint`: the unit's speaking checkpoint, reached by the offer. */
  kind: 'unittest' | 'checkpoint';
  unitId: string;
  result: SessionSummary;
  /** When the test finished: `createdAt` of every event written, and `at` of every review. */
  now: Date;
  day: LocalDay;
  /** Mints the id of each event (`newId`): one per skipped lesson, then one for the test itself, in that order. */
  newEventId: () => string;
  /** The streak after this session (`recordActivity`). */
  streak: StreakState;
  /** The course the lessons and their `newItems` come from. */
  bundle: CourseBundle;
  /** The path the learner is on. */
  steps: readonly PathStep[];
  includeSection0: boolean;
  /** The tier of an item, for scheduling. Default: the course lexicon (`importanceOfId`). */
  importanceOf?: ImportanceOf;
  /** The device's local day of an instant: a card already reviewed on `day` grades `sameDay` (decision D10). */
  dayOf?: (at: Date) => LocalDay;
};

export type TestOutWritten = SessionWritten & {
  /** Every event written, in the order of their ids: one per skipped lesson, then the test's own (`event`, the last). */
  events: SessionEvent[];
  /** The unit test reached `UNIT_TEST_PASS_SCORE`, or the checkpoint passed. */
  passed: boolean;
  /** Lesson steps this write marked completed (0 unless passed). */
  completedLessons: number;
};

/**
 * Writes a finished test-out (ADR 0008 §6: a unit test, or a checkpoint reached by the "jump ahead" offer), atomically.
 *
 * Passing completes the unit's remaining lesson steps (`testOutCompletion`, read inside the transaction from the stored
 * completed steps) with one zero-XP `lesson` event each: `completedStep: true`, the test's accuracy, `newItems` = the
 * lesson's new items, and a `good` review of each of those items that has no card yet (so the cards exist exactly as if the
 * lesson had been played; an item the test graded itself keeps the test's grade, one that already had a card is not graded
 * a second time). The lessons are only completed when the first of them is the frontier or behind it, i.e. the learner
 * has reached the unit: a test of a unit far ahead completes nothing.
 *
 * The test's own event follows the lessons:
 *  - unit test: `sessionKind: 'unittest'`, `stepId: unittest:<unitId>`, never completes a step; 15 XP for a pass, 5 for a try
 *    that failed; its grades create cards only when it passed (a failed try grades only items that have a card);
 *  - checkpoint: written like `writeSession` writes a checkpoint (`checkpointOf` verdict, `checkpointXp`), after the skipped
 *    lessons, so the frontier has reached the checkpoint by then and a pass completes it.
 * A failed try writes only that event and completes nothing, so the path stays. Streak, XP log and the legacy path row are
 * written as `writeSession` does, and the stored lesson runs are cleared (the offer is spent either way).
 */
export async function writeTestOut(r: ProgressRepo, w: TestOutWrite): Promise<TestOutWritten> {
  const { kind, unitId, result, now, day } = w;
  const checkpoint = kind === 'checkpoint' ? checkpointOf(result) : undefined;
  // A checkpoint skips lessons only when its speaking was checked: an unassessed pass (mic off, every line skipped) is
  // still an ordinary checkpoint try below, but jumping ahead needs evidence, or test-out would reward skipping.
  const passed = checkpoint ? checkpoint.passed && checkpoint.assessed : passesUnitTest(result.accuracy);
  const importance = { ...(w.importanceOf ? { importanceOf: w.importanceOf } : {}), day, ...(w.dayOf ? { dayOf: w.dayOf } : {}) };
  const lessonsById = new Map(w.bundle.units.flatMap((u) => u.lessonsData).map((l) => [l.id, l]));

  return r.transaction(async () => {
    const completed = new Set((await r.getCompletedSteps()).keys());
    const { steps: remaining } = testOutCompletion({ bundle: w.bundle, steps: w.steps, completed, unitId });
    const firstIndex = remaining.length > 0 ? w.steps.findIndex((s) => stepIdOf(s) === stepIdOf(remaining[0]!)) : -1;
    const reached = firstIndex >= 0 && firstIndex <= derivePath(completed, w.steps).nextIndex;
    const skipped = passed && reached ? remaining.filter((s): s is Extract<PathStep, { kind: 'lesson' }> => s.kind === 'lesson') : [];

    // The test's own grades first, so the skipped lessons only add cards for what the test did not touch.
    const tested = await gradeItemsDetailed(r, result, now, { existingOnly: kind === 'unittest' && !passed, ...importance });
    let newCards = tested.created.length;

    const lessonEvents: SessionEvent[] = [];
    if (skipped.length > 0) {
      const wanted = skipped.flatMap((s) => lessonsById.get(s.lessonId)?.newItems ?? []);
      const have = await r.getCards([...new Set(wanted)]);
      const taken = new Set<string>();
      for (const step of skipped) {
        const newItems = lessonsById.get(step.lessonId)?.newItems ?? [];
        const fresh = newItems.filter((id) => !have[id] && !taken.has(id));
        fresh.forEach((id) => taken.add(id));
        const graded = await gradeItemsDetailed(
          r,
          { accuracy: result.accuracy, xp: 0, newItemsLearned: fresh, itemGrades: fresh.map((itemId) => ({ itemId, grade: 'again' as const })), graded: 0, firstTryCorrect: 0, longestCorrectRun: 0 },
          now,
          importance,
        );
        newCards += graded.created.length;
        lessonEvents.push(
          buildSessionEvent({
            id: w.newEventId(),
            now,
            sessionKind: 'lesson',
            stepId: stepIdOf(step),
            completedStep: true,
            localDay: day,
            xp: 0,
            accuracy: result.accuracy,
            applied: graded.applied,
            newItems,
          }),
        );
      }
    }

    for (const [i, step] of skipped.entries()) {
      const event = lessonEvents[i]!;
      await r.appendEvent(event);
      await r.upsertCompletedStep(stepIdOf(step), event.createdAt, event.accuracy);
      await r.recordLessonCompletion({ lessonId: step.lessonId, accuracy: result.accuracy, now });
      completed.add(stepIdOf(step));
    }

    const checkpointStep: PathStep = { kind: 'checkpoint', unitId };
    const checkpointIndex = kind === 'checkpoint' ? w.steps.findIndex((s) => stepIdOf(s) === stepIdOf(checkpointStep)) : -1;
    // The skipped lessons moved the frontier, so a checkpoint right behind them is at it and completes.
    const completedStep = checkpoint !== undefined && checkpoint.passed && checkpointIndex >= 0 && checkpointIndex <= derivePath(completed, w.steps).nextIndex;
    const xp = checkpoint ? sessionXp(checkpointStep, result) : checkpointXp(passed, true);
    await r.appendXp({ amount: xp, source: 'lesson', localDay: day });
    await r.setStreak(w.streak);
    await appendSpokenAnswers(r, day, result.spokenAnswers);

    const event = buildSessionEvent({
      id: w.newEventId(),
      now,
      sessionKind: kind,
      stepId: kind === 'checkpoint' ? stepIdOf(checkpointStep) : `unittest:${unitId}`,
      completedStep,
      localDay: day,
      xp,
      accuracy: result.accuracy,
      applied: tested.applied,
      newItems: result.newItemsLearned,
    });
    await r.appendEvent(event);
    if (completedStep) {
      await r.upsertCompletedStep(stepIdOf(checkpointStep), event.createdAt, event.accuracy);
      completed.add(stepIdOf(checkpointStep));
    }

    const { nextIndex, newBefore } = derivePath(completed, w.steps);
    await r.setPath({ nextIndex, includeSection0: w.includeSection0 });
    await r.setKv(TESTOUT_RUNS_KEY, '[]');
    return {
      event,
      events: [...lessonEvents, event],
      nextIndex,
      newBefore,
      xp,
      strengthened: new Set(tested.applied.filter((a) => a.grade === 'good' || a.grade === 'easy').map((a) => a.itemId)).size,
      newCards,
      passed,
      completedLessons: skipped.length,
      ...(checkpoint ? { checkpoint } : {}),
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
  return (await loadPathState(r, steps)).nextIndex;
}

/** `loadNextIndex` with the lessons behind it that were never completed (catch-up lessons, ADR 0023). */
export async function loadPathState(r: ProgressRepo, steps: readonly PathStep[]): Promise<PathState> {
  return derivePath(new Set((await r.getCompletedSteps()).keys()), steps);
}

/**
 * The section refreshes the learner has finished (ADR 0009 §3), by the step id that ends each section, with when:
 * derived from the session events, so they survive a restart and arrive with a sync like every other completion.
 */
export async function loadSectionRefreshes(r: ProgressRepo): Promise<Record<StepId, string>> {
  return Object.fromEntries(deriveSectionRefreshes(await r.listEvents({ types: ['session'] })));
}
