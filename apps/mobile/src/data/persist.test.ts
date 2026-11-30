import {
  CHECKPOINT_FAIL_XP,
  CHECKPOINT_PASS_XP,
  REVIEW_XP_MIN,
  deriveCards,
  deriveCompletedSteps,
  deriveLessonBest,
  derivePath,
  deriveSummary,
  emptyChallengeState,
  lessonXpV2,
  newCard,
  recordActivity,
  provenItems,
  review,
  reviewFor,
  toLocalDay,
  type CardJson,
  type CheckpointResult,
  type Grade,
  type LatencySample,
  type PathStep,
  type SessionSummary,
  type SkillOutcome,
  type StreakState,
} from '@app/core';
import { SyncEvent } from '@app/sync-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('./testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { lexicon } from './content';
import { LATENCY_HISTORY_MAX, loadChallengeState, loadLatencyHistory, loadSpokenByDay } from './deviceState';
import { idN } from './testing/eventLogContract';
import {
  REPLAY_MIN_ACCURACY,
  REPLAY_WINDOW_MS,
  checkpointOf,
  ensureBaseline,
  gradeItems,
  loadNextIndex,
  loadSectionRefreshes,
  sessionXp,
  writeSession,
  type SessionTarget,
  type SessionWrite,
} from './persist';
import { createRepo as createNativeRepo } from './repo.native';
import { createRepo as createWebRepo } from './repo.web';
import type { ProgressRepo } from './types';

const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u01.l1' },
  { kind: 'lesson', lessonId: 'u01.l2' },
  { kind: 'checkpoint', unitId: 'u01' },
  { kind: 'lesson', lessonId: 'u02.l1' },
];

let databases = 0;
afterEach(() => vi.unstubAllGlobals());

const at = (day: number, hour: number) => new Date(Date.UTC(2026, 9, day, hour));
const dayOf = (now: Date) => toLocalDay(now, 'UTC');

function summary(over: Partial<SessionSummary> & { grades?: [string, Grade][] } = {}): SessionSummary {
  const { grades = [['w.a', 'good']], ...rest } = over;
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: [],
    itemGrades: grades.map(([itemId, grade]) => ({ itemId, grade })),
    graded: 4,
    firstTryCorrect: 4,
    longestCorrectRun: 0,
    ...rest,
  };
}

/** The same flows over the web repo (localStorage / memory) and the real native repo (Drizzle + migrations on node:sqlite). */
describe.each<[string, () => Promise<ProgressRepo>]>([
  [
    'web repo',
    async () => {
      vi.stubGlobal('localStorage', undefined); // the in-memory fallback
      const r = createWebRepo();
      await r.resetAll();
      return r;
    },
  ],
  ['native repo', async () => createNativeRepo(`persist-${++databases}.db`)],
])('%s', (_name, make) => {
  let repo: ProgressRepo;
  let streak: StreakState;
  let counter: number;

  beforeEach(async () => {
    repo = await make();
    streak = { current: 0, longest: 0, lastDay: null };
    counter = 0;
  });

  /** What the store does for one finished session: advance the streak, then `writeSession`. */
  async function play(
    target: SessionTarget,
    result: SessionSummary,
    now: Date,
    on: ProgressRepo = repo,
    path: readonly PathStep[] = steps,
    extra: Partial<SessionWrite> = {},
  ) {
    const day = dayOf(now);
    streak = recordActivity(streak, day);
    return writeSession(on, { target, result, now, day, dayOf, eventId: idN(++counter), streak, steps: path, includeSection0: true, ...extra });
  }

  const lesson = (lessonId: string): SessionTarget => ({ kind: 'lesson', lessonId });

  /** A repo whose `method` throws, to see what an interrupted session leaves behind. */
  function failing(method: keyof ProgressRepo): ProgressRepo {
    return { ...repo, [method]: async () => { throw new Error(`${method} failed`); } } as ProgressRepo;
  }

  const noProgress = async () => ({
    xp: await repo.totalXp(),
    streak: await repo.getStreak(),
    lessons: await repo.getLessonProgress(),
    cards: await repo.getCards(),
    path: await repo.getPath(),
    events: await repo.listEvents(),
    steps: [...(await repo.getCompletedSteps())],
    challenge: await repo.getKv('challenge_state'),
    latency: await repo.getKv('latency_history'),
  });

  describe('writeSession: speaking answers per day (ADR 0016 §2)', () => {
    it('adds the spokenAnswers of the summary to the day of every kind of session, device-only', async () => {
      await play(lesson('u01.l1'), summary({ spokenAnswers: 3 }), at(5, 8));
      await play({ kind: 'review' }, summary({ spokenAnswers: 2 }), at(5, 9));
      await play(lesson('u01.l2'), summary({ spokenAnswers: 0 }), at(6, 8));
      await play(lesson('u01.l2'), summary(), at(6, 9));
      await play({ kind: 'checkpoint', unitId: 'u01' }, summary({ spokenAnswers: 4 }), at(6, 10));
      expect(await loadSpokenByDay(repo)).toEqual({ [dayOf(at(5, 8))]: 5, [dayOf(at(6, 8))]: 4 });
      // Nothing about it reaches the event log.
      for (const e of await repo.listEvents()) expect(JSON.stringify(e)).not.toContain('spoken');
    });
  });

  describe('writeSession: a lesson', () => {
    it('completes: false (a deep chapter not passed, ADR 0026 §4) grades and earns XP but completes no step', async () => {
      const now = at(5, 8);
      const result = summary({ newItemsLearned: ['w.a'], grades: [['w.a', 'good']], accuracy: 0.5 });
      const { event, nextIndex } = await play(lesson('u01.l1'), result, now, repo, steps, { completes: false });
      expect(nextIndex).toBe(0);
      expect(event).toMatchObject({ sessionKind: 'lesson', stepId: 'lesson:u01.l1', completedStep: false, newItems: ['w.a'] });
      expect(event.xp).toBeGreaterThan(0);
      expect([...(await repo.getCompletedSteps())]).toEqual([]);
      expect(Object.keys(await repo.getCards())).toEqual(['w.a']);
      // Passing it later completes the step as usual.
      expect((await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), at(5, 9))).nextIndex).toBe(1);
    });

    it('completes the next step: event, completed step, xp, streak, lesson progress, cards and the legacy path row, together', async () => {
      const now = at(5, 8);
      // `xp` is the v1 number finishSession still reports; the XP written is XP v2: 10 + 2 first-try-correct production exercises.
      const result = summary({ xp: 15, newItemsLearned: ['w.a'], grades: [['w.a', 'good'], ['w.b', 'again']], accuracy: 0.75, productionFirstTryCorrect: 2 });

      const { event, nextIndex } = await play(lesson('u01.l1'), result, now);

      expect(nextIndex).toBe(1);
      expect(event).toEqual({
        id: idN(1),
        type: 'session',
        createdAt: now.toISOString(),
        sessionKind: 'lesson',
        stepId: 'lesson:u01.l1',
        completedStep: true,
        localDay: '2026-10-05',
        xp: 12,
        accuracy: 0.75,
        reviews: [
          { itemId: 'w.a', grade: 'good', at: now.toISOString() },
          { itemId: 'w.b', grade: 'again', at: now.toISOString() },
        ],
        newItems: ['w.a'],
      });
      expect(await repo.listEvents()).toEqual([event]);
      expect([...(await repo.getCompletedSteps())]).toEqual([['lesson:u01.l1', { completedAt: now.toISOString(), bestAccuracy: 0.75 }]]);
      expect(await repo.xpOnDay('2026-10-05')).toBe(12);
      expect(await repo.getStreak()).toEqual({ current: 1, longest: 1, lastDay: '2026-10-05' });
      expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.75, completedAt: now.toISOString() }]);
      expect(Object.keys(await repo.getCards()).sort()).toEqual(['w.a', 'w.b']);
      expect(await repo.getPath()).toEqual({ nextIndex: 1, includeSection0: true });
      expect(SyncEvent.safeParse(event).success).toBe(true);
    });

    it('creates the cards exactly as replaying the event would', async () => {
      const now = at(5, 8);
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'hard']] }), now);

      expect(await repo.getCards()).toEqual({ 'w.a': review(newCard(now), 'hard', now) });
    });

    it('walks the whole path in order', async () => {
      expect((await play(lesson('u01.l1'), summary(), at(5, 8))).nextIndex).toBe(1);
      expect((await play(lesson('u01.l2'), summary(), at(5, 9))).nextIndex).toBe(2);
      expect((await play({ kind: 'checkpoint', unitId: 'u01' }, summary(), at(5, 10))).nextIndex).toBe(3);
      expect((await play(lesson('u02.l1'), summary(), at(5, 11))).nextIndex).toBe(4);
      expect(await loadNextIndex(repo, steps)).toBe(4);
    });

    it('a replay never moves the frontier, keeps the first completion time and raises the best accuracy', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 0.5 }), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));

      const { event, nextIndex } = await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), at(6, 8));

      expect(nextIndex).toBe(2);
      expect(event.completedStep).toBe(true); // "is (or already was) completed"
      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')).toEqual({ completedAt: at(5, 8).toISOString(), bestAccuracy: 0.9 });
      expect(await repo.getPath()).toEqual({ nextIndex: 2, includeSection0: true });
      expect((await repo.getLessonProgress()).find((p) => p.lessonId === 'u01.l1')).toMatchObject({ bestAccuracy: 0.9, completedAt: at(5, 8).toISOString() });
      expect(await repo.countEvents()).toBe(3);
    });

    it('a worse replay keeps the best accuracy', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), at(5, 8));
      await play(lesson('u01.l1'), summary({ accuracy: 0.4 }), at(6, 8));
      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')?.bestAccuracy).toBe(0.9);
    });

    it('a lesson beyond the next step is locked: it logs the session but completes nothing and moves nothing', async () => {
      const { event, nextIndex } = await play(lesson('u02.l1'), summary(), at(5, 8));

      expect(nextIndex).toBe(0);
      expect(event.completedStep).toBe(false);
      expect(event.stepId).toBe('lesson:u02.l1');
      expect((await repo.getCompletedSteps()).size).toBe(0);
      expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: true });
      expect(await repo.xpOnDay('2026-10-05')).toBe(15); // the session itself still counts, as before
    });

    it('a lesson that is not on the path completes nothing', async () => {
      const { event, nextIndex } = await play(lesson('u99.l1'), summary(), at(5, 8));

      expect(nextIndex).toBe(0);
      expect(event).toMatchObject({ stepId: 'lesson:u99.l1', completedStep: false });
      expect((await repo.getCompletedSteps()).size).toBe(0);
    });

    it('a lesson inserted behind the frontier by a content update is completed when it is played, and does not move the learner', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const updated: PathStep[] = [steps[0]!, { kind: 'lesson', lessonId: 'u01.l1b' }, ...steps.slice(1)];
      expect(await loadNextIndex(repo, updated)).toBe(3); // still after u01.l2: the new lesson is behind the learner, not in front of them

      const { event, nextIndex } = await play(lesson('u01.l1b'), summary(), at(6, 8), repo, updated);

      expect(event.completedStep).toBe(true);
      expect(nextIndex).toBe(3);
      expect((await repo.getCompletedSteps()).has('lesson:u01.l1b')).toBe(true);
    });
  });

  describe('writeSession: a checkpoint (ADR 0008 §5 gate)', () => {
    const checkpoint = (over: Partial<CheckpointResult> = {}): CheckpointResult => ({ score: 0.9, passed: true, assessed: true, missedItems: [], ...over });
    const cp: SessionTarget = { kind: 'checkpoint', unitId: 'u01' };

    it('a pass earns 15, completes its step, advances the path and writes no lesson progress', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const result = summary({ xp: 99, accuracy: 0.9, grades: [['w.a', 'good']], checkpoint: checkpoint() });

      const written = await play(cp, result, at(5, 10));

      expect(written.nextIndex).toBe(3);
      expect(written.xp).toBe(CHECKPOINT_PASS_XP);
      expect(written.checkpoint).toEqual(checkpoint());
      expect(written.event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u01', completedStep: true, xp: 15, accuracy: 0.9 });
      expect(await repo.xpOnDay('2026-10-05')).toBe(15 + 15 + 15);
      expect((await repo.getLessonProgress()).map((p) => p.lessonId).sort()).toEqual(['u01.l1', 'u01.l2']);
      expect(await repo.getPath()).toEqual({ nextIndex: 3, includeSection0: true });
      expect((await repo.getCompletedSteps()).has('checkpoint:u01')).toBe(true);
    });

    it('a failed try earns 5, is logged with completedStep false, and moves neither the path nor the completed steps', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const completedBefore = [...(await repo.getCompletedSteps())];

      const written = await play(cp, summary({ accuracy: 0.5, grades: [['w.missed', 'again']], checkpoint: checkpoint({ score: 0.5, passed: false, missedItems: ['w.missed'] }) }), at(5, 10));

      expect(written.nextIndex).toBe(2);
      expect(written.xp).toBe(CHECKPOINT_FAIL_XP);
      expect(written.event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u01', completedStep: false, xp: 5 });
      expect(written.checkpoint).toMatchObject({ passed: false, missedItems: ['w.missed'] });
      expect(await repo.getPath()).toEqual({ nextIndex: 2, includeSection0: true });
      expect([...(await repo.getCompletedSteps())]).toEqual(completedBefore);
      expect((await repo.getCards())['w.missed']).toBeDefined(); // the grades still land: the missed item is now scheduled
      expect(SyncEvent.safeParse(written.event).success).toBe(true);
    });

    it('retries are unlimited: the path moves on the first pass only, and a pass after a fail completes it', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const fail = summary({ accuracy: 0.4, checkpoint: checkpoint({ score: 0.4, passed: false }) });

      expect((await play(cp, fail, at(5, 10))).nextIndex).toBe(2);
      expect((await play(cp, fail, at(5, 11))).nextIndex).toBe(2);
      const passed = await play(cp, summary({ accuracy: 0.8, checkpoint: checkpoint({ score: 0.8 }) }), at(5, 12));

      expect(passed.event.completedStep).toBe(true);
      expect(passed.nextIndex).toBe(3);
      expect((await repo.getCompletedSteps()).get('checkpoint:u01')?.completedAt).toBe(at(5, 12).toISOString());
      expect(await repo.countEvents()).toBe(5);
    });

    it('a failed replay of a checkpoint that was passed changes nothing on the path, and a passed replay changes nothing either', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      await play(cp, summary({ checkpoint: checkpoint() }), at(5, 10));
      const completedBefore = [...(await repo.getCompletedSteps())];

      const failed = await play(cp, summary({ accuracy: 0.3, checkpoint: checkpoint({ score: 0.3, passed: false }) }), at(6, 10));
      const again = await play(cp, summary({ accuracy: 0.9, checkpoint: checkpoint() }), at(6, 11));

      expect(failed.nextIndex).toBe(3);
      expect(failed.event.completedStep).toBe(false);
      expect(again.nextIndex).toBe(3);
      expect([...(await repo.getCompletedSteps())].map(([id]) => id)).toEqual(completedBefore.map(([id]) => id));
    });

    it('a pass that is beyond the frontier (a locked checkpoint) is logged and paid but completes nothing', async () => {
      const written = await play(cp, summary({ checkpoint: checkpoint() }), at(5, 10));

      expect(written.nextIndex).toBe(0);
      expect(written.event.completedStep).toBe(false);
      expect(written.xp).toBe(15);
    });

    it('an unassessed pass (every speaking line skipped) completes the step and earns 5', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));

      const written = await play(cp, summary({ checkpoint: { score: 1, passed: true, assessed: false, missedItems: [] } }), at(5, 10));

      expect(written.xp).toBe(5);
      expect(written.event.completedStep).toBe(true);
      expect(written.nextIndex).toBe(3);
    });

    it('judges a summary without a checkpoint verdict by its accuracy: 70% passes, 69% fails', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));

      expect((await play(cp, summary({ accuracy: 0.69 }), at(5, 10))).event.completedStep).toBe(false);
      expect((await play(cp, summary({ accuracy: 0.7 }), at(5, 11))).event.completedStep).toBe(true);
    });

    it('is all or nothing: a failing write leaves the failed try out entirely', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const before = await noProgress();

      await expect(play(cp, summary({ checkpoint: checkpoint() }), at(5, 10), failing('upsertCompletedStep'))).rejects.toThrow('upsertCompletedStep failed');

      expect(await noProgress()).toEqual(before);
    });
  });

  describe('writeSession: a review', () => {
    it('grades only items that already have a card, logs only those, earns review XP v2 for the items graded and never touches the path', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.has_card', 'good']] }), at(5, 8));
      const pathBefore = await repo.getPath();
      const completedBefore = await repo.getCompletedSteps();

      const { event, xp, newCards } = await play({ kind: 'review' }, summary({ xp: 99, accuracy: 0.5, grades: [['w.has_card', 'again'], ['w.never_taught', 'good']] }), at(6, 8));

      // One item was actually graded (the never-taught one is skipped): round(1 x 0.5) = 1, raised to the minimum of 2.
      expect(xp).toBe(2);
      expect(newCards).toBe(0);
      expect(event).toEqual({
        id: idN(2),
        type: 'session',
        createdAt: at(6, 8).toISOString(),
        sessionKind: 'review',
        completedStep: false,
        localDay: '2026-10-06',
        xp: 2,
        accuracy: 0.5,
        reviews: [{ itemId: 'w.has_card', grade: 'again', at: at(6, 8).toISOString() }],
      });
      expect(Object.keys(await repo.getCards())).toEqual(['w.has_card']);
      expect(await repo.xpOnDay('2026-10-06')).toBe(2);
      expect(await repo.getPath()).toEqual(pathBefore);
      expect(await repo.getCompletedSteps()).toEqual(completedBefore);
      expect(SyncEvent.safeParse(event).success).toBe(true);
    });

    it('a review with nothing to grade still logs the session and the minimum XP', async () => {
      const { event } = await play({ kind: 'review' }, summary({ grades: [] }), at(5, 8));
      expect(event.reviews).toEqual([]);
      expect(await repo.totalXp()).toBe(REVIEW_XP_MIN);
      expect(await repo.countEvents()).toBe(1);
    });

    it('a section refresh (ADR 0009 §3) records the step that ends its section, completes nothing, and is found again from the log', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good']] }), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      await play({ kind: 'checkpoint', unitId: 'u01' }, summary({ checkpoint: { score: 1, passed: true, assessed: true, missedItems: [] } }), at(5, 10));
      const completedBefore = await repo.getCompletedSteps();
      expect(await loadSectionRefreshes(repo)).toEqual({});

      const { event } = await play({ kind: 'review', sectionRefreshOf: 'checkpoint:u01' }, summary({ grades: [['w.a', 'good']] }), at(6, 8));

      expect(event).toMatchObject({ sessionKind: 'review', stepId: 'checkpoint:u01', completedStep: false, xp: 2 });
      // The wire format as deployed accepts it: a `review` with a step id, nothing new.
      expect(SyncEvent.safeParse(event).success).toBe(true);
      expect(await repo.getCompletedSteps()).toEqual(completedBefore);
      expect(await loadNextIndex(repo, steps)).toBe(3);
      expect(await loadSectionRefreshes(repo)).toEqual({ 'checkpoint:u01': at(6, 8).toISOString() });
      // A refresh anchored to a lesson step is still no play of that lesson.
      await play({ kind: 'review', sectionRefreshOf: 'lesson:u01.l2' }, summary({ accuracy: 0.1, grades: [['w.a', 'again']] }), at(6, 9));
      expect(deriveLessonBest(await repo.listEvents())['u01.l2']).toMatchObject({ bestAccuracy: 1 });
    });

    it('pays clamp(round(items graded x accuracy), 2, 20): 10 items at 90% = 9, 30 items at 100% = 20', async () => {
      const cardIds = Array.from({ length: 30 }, (_, i) => `w.r${i}`);
      await play(lesson('u01.l1'), summary({ grades: cardIds.map((id): [string, Grade] => [id, 'good']) }), at(5, 8));

      const ten = await play({ kind: 'review' }, summary({ accuracy: 0.9, grades: cardIds.slice(0, 10).map((id): [string, Grade] => [id, 'good']) }), at(6, 8));
      const thirty = await play({ kind: 'review' }, summary({ accuracy: 1, grades: cardIds.map((id): [string, Grade] => [id, 'good']) }), at(6, 9));

      expect(ten.xp).toBe(9);
      expect(thirty.xp).toBe(20);
    });

    it('does not count the same item twice, nor an item it did not grade', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good'], ['w.b', 'good']] }), at(5, 8));

      const dup = await play({ kind: 'review' }, summary({ accuracy: 1, grades: [['w.a', 'good'], ['w.a', 'good'], ['w.b', 'good'], ['w.z', 'good']] }), at(6, 8));

      expect(dup.xp).toBe(2); // w.a and w.b: 2 distinct items graded (w.z skipped)
    });
  });

  describe('writeSession: replaying a lesson (ADR 0008 §5)', () => {
    const first = at(5, 8);
    const plus = (ms: number) => new Date(first.getTime() + ms);
    const HOUR = 3_600_000;

    it('a replay of a lesson completed less than 24 h ago with >= 95% earns 2 XP, whatever its own accuracy', async () => {
      const original = await play(lesson('u01.l1'), summary({ accuracy: 1 }), first);
      expect(original.xp).toBe(15);

      const perfect = await play(lesson('u01.l1'), summary({ accuracy: 1, productionFirstTryCorrect: 5 }), plus(HOUR));
      const sloppy = await play(lesson('u01.l1'), summary({ accuracy: 0.4 }), plus(2 * HOUR));

      expect(perfect.xp).toBe(2);
      expect(sloppy.xp).toBe(2); // the perfect play is still inside the window: alternating sloppy and perfect replays cannot farm XP
      expect(perfect.event).toMatchObject({ xp: 2, completedStep: true, stepId: 'lesson:u01.l1' });
      expect(await repo.xpOnDay('2026-10-05')).toBe(15 + 2 + 2);
    });

    it('24 h is the boundary: 1 ms short of it is still a replay, exactly 24 h is a new lesson', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 1 }), first);
      await play(lesson('u01.l2'), summary({ accuracy: 1 }), first); // a second lesson with one perfect session, for the exact boundary

      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), plus(REPLAY_WINDOW_MS - 1))).xp).toBe(2);
      expect((await play(lesson('u01.l2'), summary({ accuracy: 1 }), plus(REPLAY_WINDOW_MS))).xp).toBe(15);
    });

    it('a session that falls out of the window stops counting, a later perfect one keeps it going', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 1 }), first); // 08:00 day 5
      await play(lesson('u01.l1'), summary({ accuracy: 0.97 }), at(5, 20)); // a replay: 2 XP, and itself a recent >= 95% session

      // 09:00 day 6: 25 h after the first play, 13 h after the second.
      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), at(6, 9))).xp).toBe(2);
      // 22:00 day 6: the first two are older than 24 h, the one at 09:00 day 6 is not.
      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), at(6, 22))).xp).toBe(2);
      // 23:00 day 7: even the play at 22:00 day 6 is now 25 h old, so nothing is recent any more.
      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), at(7, 23))).xp).toBe(15);
    });

    it('0.95 is the accuracy boundary: 19 of 20 counts, 0.9499 does not', async () => {
      expect(REPLAY_MIN_ACCURACY).toBe(0.95);
      await play(lesson('u01.l1'), summary({ accuracy: 19 / 20 }), first);
      await play(lesson('u01.l2'), summary({ accuracy: 0.9499 }), first);

      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), plus(HOUR))).xp).toBe(2);
      expect((await play(lesson('u01.l2'), summary({ accuracy: 1 }), plus(HOUR))).xp).toBe(15);
    });

    it('a recent play below 95% does not make the next play a replay, however many there are', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), first);

      expect((await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), plus(HOUR))).xp).toBe(10);
      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), plus(2 * HOUR))).xp).toBe(15);
    });

    it('the step must have been completed before: a lesson beyond the frontier pays in full every time', async () => {
      const a = await play(lesson('u02.l1'), summary({ accuracy: 1 }), first);
      const b = await play(lesson('u02.l1'), summary({ accuracy: 1 }), plus(HOUR));

      expect(a.event.completedStep).toBe(false);
      expect([a.xp, b.xp]).toEqual([15, 15]);
    });

    it('only the same step counts: a perfect play of another lesson, a checkpoint or a review does not', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 1 }), first);
      await play(lesson('u01.l2'), summary({ accuracy: 0.8 }), plus(HOUR)); // completes l2 but not >= 95%
      await play({ kind: 'review' }, summary({ accuracy: 1 }), plus(2 * HOUR));
      // A perfect section refresh anchored to the step (ADR 0009 §3) is a review, not a play of the lesson.
      await play({ kind: 'review', sectionRefreshOf: 'lesson:u01.l2' }, summary({ accuracy: 1 }), plus(2 * HOUR + 1));

      expect((await play(lesson('u01.l2'), summary({ accuracy: 1 }), plus(3 * HOUR))).xp).toBe(15);
    });

    it('a step completed by a baseline (no session in the log) pays in full', async () => {
      await repo.upsertCompletedStep('lesson:u01.l1', first.toISOString(), 1);

      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), plus(HOUR))).xp).toBe(15);
    });

    it('a session in the future (a clock that went back) is not "within the last 24 h"', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 1 }), plus(5 * HOUR));

      expect((await play(lesson('u01.l1'), summary({ accuracy: 1 }), first)).xp).toBe(15);
    });

    it('does not apply to checkpoints or reviews', async () => {
      await play(lesson('u01.l1'), summary(), first);
      await play(lesson('u01.l2'), summary(), plus(HOUR));
      const cp: SessionTarget = { kind: 'checkpoint', unitId: 'u01' };
      const verdict: CheckpointResult = { score: 1, passed: true, assessed: true, missedItems: [] };

      expect((await play(cp, summary({ checkpoint: verdict }), plus(2 * HOUR))).xp).toBe(15);
      expect((await play(cp, summary({ checkpoint: verdict }), plus(3 * HOUR))).xp).toBe(15);
    });
  });

  describe('writeSession: what the learner earned', () => {
    it('counts the items graded good or easy as strengthened, and the cards it created as new', async () => {
      const first = await play(
        lesson('u01.l1'),
        summary({ grades: [['w.a', 'good'], ['w.b', 'easy'], ['w.c', 'hard'], ['w.d', 'again']] }),
        at(5, 8),
      );
      expect(first).toMatchObject({ strengthened: 2, newCards: 4 });

      const second = await play(
        lesson('u01.l2'),
        summary({ grades: [['w.a', 'good'], ['w.c', 'good'], ['w.e', 'good'], ['w.d', 'hard']] }),
        at(5, 9),
      );
      expect(second).toMatchObject({ strengthened: 3, newCards: 1 }); // w.a, w.c and the new w.e; only w.e is a new card
    });

    it('a review creates no cards', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good']] }), at(5, 8));

      const out = await play({ kind: 'review' }, summary({ grades: [['w.a', 'good'], ['w.z', 'good']] }), at(6, 8));

      expect(out).toMatchObject({ strengthened: 1, newCards: 0 });
    });

    it('a session with no grades earns nothing to strengthen', async () => {
      expect(await play(lesson('u01.l1'), summary({ grades: [] }), at(5, 8))).toMatchObject({ strengthened: 0, newCards: 0, xp: 15 });
    });
  });

  describe('gradeItems: importance and warm-up (ADR 0008 §2-§3)', () => {
    const now = at(5, 8);
    const tier = (id: string) => (id === 'w.core' ? 1 : id === 'w.rare' ? 5 : 3);

    it('schedules each card towards its tier: tier 1 comes back sooner than tier 5, and tier 3 is the stock scheduler', async () => {
      await gradeItems(repo, summary({ grades: [['w.core', 'easy'], ['w.mid', 'easy'], ['w.rare', 'easy']] }), now, { importanceOf: tier });

      const cards = await repo.getCards();
      expect(cards['w.core']).toEqual(review(newCard(now), 'easy', now, { importance: 1 }));
      expect(cards['w.rare']).toEqual(review(newCard(now), 'easy', now, { importance: 5 }));
      expect(cards['w.mid']).toEqual(review(newCard(now), 'easy', now)); // the stock scheduler: tier 3 is today's behaviour
      expect(new Date(cards['w.core']!.due).getTime()).toBeLessThan(new Date(cards['w.mid']!.due).getTime());
      expect(new Date(cards['w.mid']!.due).getTime()).toBeLessThan(new Date(cards['w.rare']!.due).getTime());
    });

    it('defaults to the importance in the course lexicon', async () => {
      const ids = Object.keys(lexicon);
      const core = ids.find((id) => lexicon[id]!.importance === 1)!;
      const rare = ids.find((id) => lexicon[id]!.importance === 5)!;

      await gradeItems(repo, summary({ grades: [[core, 'easy'], [rare, 'easy']] }), now);

      const cards = await repo.getCards();
      expect(cards[core]).toEqual(review(newCard(now), 'easy', now, { importance: 1 }));
      expect(cards[core]).not.toEqual(review(newCard(now), 'easy', now)); // it really is a different schedule from the stock one
      expect(cards[rare]).toEqual(review(newCard(now), 'easy', now, { importance: 5 }));
    });

    it('a card written live is the card the event log replays, when the replay uses the same tier', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.core', 'easy']] }), at(5, 8), repo, steps, { importanceOf: tier });
      await play(lesson('u01.l2'), summary({ grades: [['w.core', 'good']] }), at(25, 8), repo, steps, { importanceOf: tier });
      const events = await repo.listEvents();

      const replayed = deriveCards(events, { review: reviewFor(1), itemIds: new Set(['w.core']) });

      expect(replayed['w.core']).toEqual((await repo.getCards())['w.core']);
      // `deriveCards` takes ONE review function: a replay that ignores the tier produces a different card.
      expect(deriveCards(events, { itemIds: new Set(['w.core']) })['w.core']).not.toEqual(replayed['w.core']);
    });

    it('items only a warm-up graded are graded existingOnly: a card that exists is updated, one that does not is not created', async () => {
      await gradeItems(repo, summary({ grades: [['w.has', 'good']] }), at(1, 8));

      const applied = await gradeItems(
        repo,
        summary({ grades: [['w.has', 'again'], ['w.warm_only', 'good'], ['w.lesson', 'good']], warmupItems: ['w.has', 'w.warm_only'] }),
        now,
      );

      expect(applied).toEqual([{ itemId: 'w.has', grade: 'again' }, { itemId: 'w.lesson', grade: 'good' }]);
      expect(Object.keys(await repo.getCards()).sort()).toEqual(['w.has', 'w.lesson']);
    });

    it('writeSession leaves a warm-up-only item out of the event and of newCards', async () => {
      const written = await play(lesson('u01.l1'), summary({ grades: [['w.warm_only', 'good'], ['w.lesson', 'good']], warmupItems: ['w.warm_only'], newItemsLearned: ['w.lesson'] }), now);

      expect(written.event.reviews.map((r) => r.itemId)).toEqual(['w.lesson']);
      expect(written.newCards).toBe(1);
      expect(Object.keys(await repo.getCards())).toEqual(['w.lesson']);
    });
  });

  describe('writeSession: the challenge state and the latency history (ADR 0008 §4-§5)', () => {
    const outcomes = (skill: SkillOutcome['skill'], n: number, firstTryCorrect = true, weight = 1): SkillOutcome[] =>
      Array.from({ length: n }, () => ({ skill, firstTryCorrect, weight }));
    const latencies = (from: number, n: number, kind: LatencySample['kind'] = 'type_ar'): LatencySample[] =>
      Array.from({ length: n }, (_, i) => ({ kind, ms: from + i, firstTryCorrect: true }));

    it('folds the lesson skill outcomes into the stored state and returns before and after', async () => {
      const out = await play(lesson('u01.l1'), summary({ skillOutcomes: [...outcomes('production', 11), ...outcomes('recognition', 2, false)] }), at(5, 8));

      expect(out.challenge?.before).toEqual(emptyChallengeState());
      expect(out.challenge?.after.production.window).toHaveLength(11);
      expect(out.challenge?.after.production.level).toBe(0); // 11 samples are not enough to escalate (12)
      expect(await loadChallengeState(repo)).toEqual(out.challenge?.after);
    });

    it('escalates a skill at > 90% over >= 12 samples, across sessions, and resets its window', async () => {
      await play(lesson('u01.l1'), summary({ skillOutcomes: outcomes('production', 8) }), at(5, 8));
      const out = await play(lesson('u01.l2'), summary({ skillOutcomes: outcomes('production', 4) }), at(5, 9)); // the 12th sample escalates

      expect(out.challenge?.before.production).toMatchObject({ level: 0 });
      expect(out.challenge?.after.production).toEqual({ level: 1, window: [] });
      expect((await loadChallengeState(repo)).production.level).toBe(1);
    });

    it('eases a skill at < 65% over >= 8 samples', async () => {
      await play(lesson('u01.l1'), summary({ skillOutcomes: outcomes('listening', 12) }), at(5, 8)); // up to level 1
      expect((await loadChallengeState(repo)).listening.level).toBe(1);

      await play(lesson('u01.l2'), summary({ skillOutcomes: outcomes('listening', 8, false) }), at(5, 9));

      expect((await loadChallengeState(repo)).listening).toEqual({ level: 0, window: [] });
    });

    it('stores a self-graded speaking outcome at half weight', async () => {
      await play(lesson('u01.l1'), summary({ skillOutcomes: [{ skill: 'speaking', firstTryCorrect: true, weight: 0.5 }] }), at(5, 8));

      expect((await loadChallengeState(repo)).speaking.window).toEqual([{ ok: true, w: 0.5 }]);
    });

    it("'gentle' keeps every level at 0 while the windows fill, and adaptive resumes from them", async () => {
      const gentle = await play(lesson('u01.l1'), summary({ skillOutcomes: outcomes('production', 14) }), at(5, 8), repo, steps, { challengeMode: 'gentle' });
      expect(gentle.challenge?.after.production).toMatchObject({ level: 0 });
      expect(gentle.challenge?.after.production.window).toHaveLength(14);

      const adaptive = await play(lesson('u01.l2'), summary({ skillOutcomes: outcomes('production', 1) }), at(5, 9), repo, steps, { challengeMode: 'adaptive' });
      expect(adaptive.challenge?.after.production.level).toBe(1);
    });

    it('a lesson with no skill outcomes writes no challenge state; a checkpoint and a review never fold any', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const verdict: CheckpointResult = { score: 1, passed: true, assessed: true, missedItems: [] };
      const withOutcomes = { skillOutcomes: outcomes('production', 20), latencies: latencies(100, 10), checkpoint: verdict };

      const cp = await play({ kind: 'checkpoint', unitId: 'u01' }, summary(withOutcomes), at(5, 10));
      const rv = await play({ kind: 'review' }, summary({ skillOutcomes: outcomes('production', 20), latencies: latencies(100, 10) }), at(5, 11));

      expect(cp.challenge).toBeUndefined();
      expect(rv.challenge).toBeUndefined();
      expect(await repo.getKv('challenge_state')).toBeNull();
      expect(await repo.getKv('latency_history')).toBeNull();
    });

    it('appends the answer times to the history in order', async () => {
      await play(lesson('u01.l1'), summary({ latencies: latencies(1000, 3) }), at(5, 8));
      const out = await play(lesson('u01.l2'), summary({ latencies: [{ kind: 'listen_select', ms: 4000, firstTryCorrect: false }] }), at(5, 9));

      expect(out.latencyHistory?.map((l) => [l.kind, l.ms])).toEqual([['type_ar', 1000], ['type_ar', 1001], ['type_ar', 1002], ['listen_select', 4000]]);
      expect(await loadLatencyHistory(repo)).toEqual(out.latencyHistory);
    });

    it(`keeps only the last ${LATENCY_HISTORY_MAX} samples`, async () => {
      await play(lesson('u01.l1'), summary({ latencies: latencies(0, 250) }), at(5, 8));
      const out = await play(lesson('u01.l2'), summary({ latencies: latencies(1000, 100) }), at(5, 9));

      const history = await loadLatencyHistory(repo);
      expect(history).toHaveLength(LATENCY_HISTORY_MAX);
      expect(out.latencyHistory).toEqual(history);
      expect(history[0]!.ms).toBe(50); // 350 samples in all: the first 50 are gone
      expect(history.at(-1)!.ms).toBe(1099);
    });

    it('a single session with more samples than the cap keeps its last ones', async () => {
      await play(lesson('u01.l1'), summary({ latencies: latencies(0, 500) }), at(5, 8));

      const history = await loadLatencyHistory(repo);
      expect(history).toHaveLength(LATENCY_HISTORY_MAX);
      expect(history[0]!.ms).toBe(200);
    });

    it('starts over from a corrupt stored value instead of failing the session', async () => {
      await repo.setKv('challenge_state', '{broken');
      await repo.setKv('latency_history', '"nonsense"');

      const out = await play(lesson('u01.l1'), summary({ skillOutcomes: outcomes('production', 2), latencies: latencies(5, 2) }), at(5, 8));

      expect(out.challenge?.before).toEqual(emptyChallengeState());
      expect(out.challenge?.after.production.window).toHaveLength(2);
      expect(out.latencyHistory).toHaveLength(2);
    });

    it.each<keyof ProgressRepo>(['setKv', 'appendEvent', 'upsertCards'])('is all or nothing: when %s fails the challenge state and the history are untouched', async (method) => {
      await play(lesson('u01.l1'), summary({ skillOutcomes: outcomes('production', 3), latencies: latencies(1, 3) }), at(5, 8));
      const before = await noProgress();

      await expect(
        play(lesson('u01.l2'), summary({ skillOutcomes: outcomes('production', 9), latencies: latencies(100, 4), grades: [['w.x', 'good']] }), at(5, 9), failing(method)),
      ).rejects.toThrow(`${method} failed`);

      expect(await noProgress()).toEqual(before);
    });
  });

  describe('writeSession: all or nothing', () => {
    it.each<keyof ProgressRepo>(['recordLessonCompletion', 'appendXp', 'setStreak', 'upsertCards', 'appendEvent', 'upsertCompletedStep', 'setPath'])(
      'leaves the database exactly as it was when %s fails',
      async (method) => {
        await play(lesson('u01.l1'), summary({ grades: [['w.old', 'good']] }), at(5, 8));
        const before = await noProgress();

        await expect(play(lesson('u01.l2'), summary({ grades: [['w.new', 'good']] }), at(5, 9), failing(method))).rejects.toThrow(`${method} failed`);

        expect(await noProgress()).toEqual(before);
      },
    );

    it('does the same for a checkpoint and for a review', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.old', 'good']] }), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const before = await noProgress();

      await expect(play({ kind: 'checkpoint', unitId: 'u01' }, summary(), at(5, 10), failing('setPath'))).rejects.toThrow('setPath failed');
      await expect(play({ kind: 'review' }, summary({ grades: [['w.old', 'again']] }), at(5, 11), failing('appendEvent'))).rejects.toThrow('appendEvent failed');

      expect(await noProgress()).toEqual(before);
    });

    it('can be retried after a failure, and the retry is recorded once', async () => {
      await expect(play(lesson('u01.l1'), summary(), at(5, 8), failing('appendEvent'))).rejects.toThrow();
      streak = { current: 0, longest: 0, lastDay: null }; // the store recomputes it from its own state

      await play(lesson('u01.l1'), summary(), at(5, 8));

      expect(await repo.countEvents()).toBe(1);
      expect(await repo.totalXp()).toBe(15);
    });
  });

  describe('the caches equal what the event log derives (the sync contract)', () => {
    it('after a baseline and a mixed run of sessions, cards, XP, streak, completed steps, lesson bests and the path all agree', async () => {
      // A learner from before the event log: 1 lesson done, 2 cards, 2 days of XP, a 2-day streak.
      const d0 = new Date('2026-09-20T08:00:00.000Z');
      const d1 = new Date('2026-09-25T08:00:00.000Z');
      await repo.upsertCards([
        { itemId: 'w.a', card: review(newCard(d0), 'good', d0) },
        { itemId: 'w.b', card: review(newCard(d1), 'hard', d1) },
      ]);
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });
      await repo.appendXp({ amount: 15, source: 'lesson', localDay: '2026-10-04' });
      await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.9, now: new Date('2026-10-03T10:00:00.000Z') });
      await repo.setStreak({ current: 2, longest: 2, lastDay: '2026-10-04' });
      streak = { current: 2, longest: 2, lastDay: '2026-10-04' };
      await repo.setPath({ nextIndex: 1, includeSection0: true });
      expect((await ensureBaseline(repo, steps, at(5, 7), () => idN(++counter))).written).toBe(true);

      await play(lesson('u01.l2'), summary({ grades: [['w.a', 'good'], ['w.c', 'good']], newItemsLearned: ['w.c'], accuracy: 0.8, xp: 12 }), at(5, 8));
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'hard']], accuracy: 1, xp: 15 }), at(5, 9)); // a replay
      await play({ kind: 'review' }, summary({ grades: [['w.a', 'again'], ['w.b', 'good'], ['w.zz', 'good']] }), at(6, 8));
      await play({ kind: 'checkpoint', unitId: 'u01' }, summary({ grades: [['w.d', 'easy']], accuracy: 0.7 }), at(6, 9));

      const events = await repo.listEvents();
      expect(events.map((e) => e.type)).toEqual(['baseline', 'session', 'session', 'session', 'session']);
      for (const e of events) expect(SyncEvent.safeParse(e).success).toBe(true);

      expect(deriveCards(events)).toEqual(await repo.getCards());
      expect([...deriveCompletedSteps(events)]).toEqual([...(await repo.getCompletedSteps())]);
      expect(derivePath(new Set((await repo.getCompletedSteps()).keys()), steps).nextIndex).toBe((await repo.getPath()).nextIndex);
      expect(derivePath(new Set(deriveCompletedSteps(events).keys()), steps).nextIndex).toBe(3);

      const summaryOfLog = deriveSummary(events, '2026-10-06');
      expect(summaryOfLog.xpByDay).toEqual(await repo.xpByDay('0000-01-01'));
      expect(summaryOfLog.totalXp).toBe(await repo.totalXp());
      expect(summaryOfLog.streak).toEqual(await repo.getStreak());

      expect(deriveLessonBest(events)).toEqual(Object.fromEntries((await repo.getLessonProgress()).map((p) => [p.lessonId, { bestAccuracy: p.bestAccuracy, completedAt: p.completedAt }])));
    });

    it('holds for same-day grades and recognition-only grades (decision D10)', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good'], ['w.b', 'good']] }), at(5, 8));
      const first = await repo.getCards(['w.a', 'w.b']);
      // Later the same day: nothing moves but an `again`, which only brings the due date to a day from now.
      await play(lesson('u01.l2'), summary({ grades: [['w.a', 'hard'], ['w.b', 'again']] }), at(5, 10));
      const sameDay = await repo.getCards(['w.a', 'w.b']);
      expect(sameDay['w.a']).toEqual(first['w.a']);
      expect(sameDay['w.b']!.reps).toBe(first['w.b']!.reps);
      expect(sameDay['w.b']!.due).toBe(new Date(at(6, 10)).toISOString());
      // A recognition-only `hard` on a card whose only grade is its intro is its first graded answer: applied and logged as
      // `good`, still marked `recognitionOnly` so the proven level does not count it (ADR 0027 §2).
      await play({ kind: 'review' }, summary({ itemGrades: [{ itemId: 'w.a', grade: 'hard', recognitionOnly: true }] }), at(6, 8));
      const firstGraded = (await repo.getCards(['w.a']))['w.a']!;
      expect(firstGraded.reps).toBe(first['w.a']!.reps + 1);
      expect(firstGraded).toEqual(review(first['w.a']!, 'good', at(6, 8)));
      let events = await repo.listEvents();
      let last = events[events.length - 1]!;
      expect(last.type === 'session' && last.reviews).toEqual([{ itemId: 'w.a', grade: 'good', at: at(6, 8).toISOString(), recognitionOnly: true }]);
      expect(provenItems([last], await repo.getCards(), at(6, 9)).has('w.a')).toBe(false);
      // A recognition-only `hard` the next day, before that card is due, changes nothing but is logged as such.
      await play({ kind: 'review' }, summary({ itemGrades: [{ itemId: 'w.a', grade: 'hard', recognitionOnly: true }] }), at(7, 8));
      expect((await repo.getCards(['w.a']))['w.a']).toEqual(firstGraded);
      events = await repo.listEvents();
      last = events[events.length - 1]!;
      expect(last.type === 'session' && last.reviews).toEqual([{ itemId: 'w.a', grade: 'hard', at: at(7, 8).toISOString(), recognitionOnly: true }]);
      for (const e of events) expect(SyncEvent.safeParse(e).success).toBe(true);
      expect(deriveCards(events)).toEqual(await repo.getCards());
    });

    it('holds for a fresh install too (no baseline at all)', async () => {
      // December: a plain `hard` from before LEGACY_HARD_BEFORE replays as a recognition, which no live grade today is.
      const dec = (day: number, hour: number) => new Date(Date.UTC(2026, 11, day, hour));
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good'], ['w.b', 'good']] }), dec(5, 8));
      await play(lesson('u01.l2'), summary({ grades: [['w.a', 'again']] }), dec(6, 8));
      await play({ kind: 'review' }, summary({ grades: [['w.b', 'hard']] }), dec(7, 8));

      const events = await repo.listEvents();
      expect(events.every((e) => e.type === 'session')).toBe(true);
      expect(deriveCards(events)).toEqual(await repo.getCards());
      expect(deriveSummary(events, '2026-12-07').streak).toEqual(await repo.getStreak());
      expect(deriveSummary(events, '2026-12-07').totalXp).toBe(await repo.totalXp());
    });
  });

  describe('gradeItems', () => {
    it('returns exactly the grades it applied', async () => {
      await repo.upsertCards([{ itemId: 'w.has', card: newCard(at(1, 8)) }]);

      const created = await gradeItems(repo, summary({ grades: [['w.has', 'good'], ['w.new', 'again']] }), at(5, 8));
      expect(created).toEqual([{ itemId: 'w.has', grade: 'good' }, { itemId: 'w.new', grade: 'again' }]);

      const onlyExisting = await gradeItems(repo, summary({ grades: [['w.has', 'hard'], ['w.never', 'good']] }), at(6, 8), { existingOnly: true });
      expect(onlyExisting).toEqual([{ itemId: 'w.has', grade: 'hard' }]);
      expect(Object.keys(await repo.getCards()).sort()).toEqual(['w.has', 'w.new']);
    });

    it('existingOnly still creates the cards of items the session introduced (allowNew: a missed word in a review)', async () => {
      const result = summary({ grades: [['w.missed', 'good'], ['w.other', 'good']] });
      const applied = await gradeItems(repo, result, at(6, 8), { existingOnly: true, allowNew: ['w.missed'] });
      expect(applied).toEqual([{ itemId: 'w.missed', grade: 'good' }]);
      expect(Object.keys(await repo.getCards())).toEqual(['w.missed']);
    });

    it('does nothing without grades', async () => {
      expect(await gradeItems(repo, summary({ grades: [] }), at(5, 8))).toEqual([]);
      expect(await repo.countCards()).toBe(0);
    });

    it('applies the FSRS review to the stored card', async () => {
      const stored: CardJson = review(newCard(at(1, 8)), 'good', at(1, 8));
      await repo.upsertCards([{ itemId: 'w.has', card: stored }]);
      await gradeItems(repo, summary({ grades: [['w.has', 'again']] }), at(5, 8));
      expect((await repo.getCards(['w.has']))['w.has']).toEqual(review(stored, 'again', at(5, 8)));
    });
  });

  describe('sessionXp (XP v2)', () => {
    it('lesson: 10, +5 at 100%, +1 per first-try-correct production exercise (max +5), 2 for a replay; the summary xp is not read', () => {
      expect(sessionXp(lesson('u01.l1'), summary({ xp: 17, accuracy: 0.85 }))).toBe(10);
      expect(sessionXp(lesson('u01.l1'), summary({ xp: 17, accuracy: 1 }))).toBe(lessonXpV2({ accuracy: 1 }));
      expect(sessionXp(lesson('u01.l1'), summary({ accuracy: 1, productionFirstTryCorrect: 3 }))).toBe(18);
      expect(sessionXp(lesson('u01.l1'), summary({ accuracy: 0.5, productionFirstTryCorrect: 9 }))).toBe(15);
      expect(sessionXp(lesson('u01.l1'), summary({ accuracy: 1, productionFirstTryCorrect: 5 }), { replayOfRecentPerfect: true })).toBe(2);
    });

    it('checkpoint: 15 for a pass, 5 for a fail and for an unassessed pass', () => {
      const cp: SessionTarget = { kind: 'checkpoint', unitId: 'u01' };
      expect(sessionXp(cp, summary({ checkpoint: { score: 0.8, passed: true, assessed: true, missedItems: [] } }))).toBe(15);
      expect(sessionXp(cp, summary({ checkpoint: { score: 0.4, passed: false, assessed: true, missedItems: [] } }))).toBe(5);
      expect(sessionXp(cp, summary({ checkpoint: { score: 1, passed: true, assessed: false, missedItems: [] } }))).toBe(5);
      expect(sessionXp(cp, summary({ accuracy: 0.9 }))).toBe(15); // no verdict: judged by accuracy
    });

    it('review: clamp(round(items x accuracy), 2, 20); the items default to the distinct graded ids', () => {
      const grades = (n: number): [string, Grade][] => Array.from({ length: n }, (_, i) => [`w.${i}`, 'good']);
      expect(sessionXp({ kind: 'review' }, summary({ accuracy: 0.8, grades: grades(10) }))).toBe(8);
      expect(sessionXp({ kind: 'review' }, summary({ accuracy: 1, grades: grades(1) }))).toBe(2);
      expect(sessionXp({ kind: 'review' }, summary({ accuracy: 1, grades: grades(40) }))).toBe(20);
      expect(sessionXp({ kind: 'review' }, summary({ accuracy: 0.5, grades: grades(10) }), { itemsReviewed: 15 })).toBe(8);
    });
  });

  describe('checkpointOf', () => {
    it('is the verdict of the summary when it has one, else the accuracy against the gate', () => {
      const verdict = { score: 0.3, passed: false, assessed: true, missedItems: ['w.a'] };
      expect(checkpointOf(summary({ accuracy: 1, checkpoint: verdict }))).toBe(verdict);
      expect(checkpointOf(summary({ accuracy: 0.7 }))).toEqual({ score: 0.7, passed: true, assessed: true, missedItems: [] });
      expect(checkpointOf(summary({ accuracy: 0.69 }))).toMatchObject({ passed: false });
    });
  });

  describe('ensureBaseline', () => {
    const baselineIds = () => idN(100);

    async function seedLegacy(kind: 'cards' | 'xp' | 'lessons' | 'path' | 'all') {
      if (kind === 'cards' || kind === 'all') await repo.upsertCards([{ itemId: 'w.a', card: review(newCard(at(1, 8)), 'good', at(1, 8)) }]);
      if (kind === 'xp' || kind === 'all') await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });
      if (kind === 'lessons' || kind === 'all') await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.8, now: at(3, 10) });
      if (kind === 'path' || kind === 'all') await repo.setPath({ nextIndex: 2, includeSection0: true });
    }

    it('writes nothing on a fresh install', async () => {
      expect(await ensureBaseline(repo, steps, at(5, 7), baselineIds)).toEqual({ written: false, dropped: [] });
      expect(await repo.countEvents()).toBe(0);
      expect((await repo.getCompletedSteps()).size).toBe(0);
    });

    it.each(['cards', 'xp', 'lessons', 'path'] as const)('writes a baseline when %s alone exist', async (kind) => {
      await seedLegacy(kind);

      expect((await ensureBaseline(repo, steps, at(5, 7), baselineIds)).written).toBe(true);

      const events = await repo.listEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ id: idN(100), type: 'baseline', createdAt: at(5, 7).toISOString() });
      expect(SyncEvent.safeParse(events[0]).success).toBe(true);
    });

    it('builds the baseline from every legacy table and fills completed_steps from path.nextIndex', async () => {
      await seedLegacy('all');
      await repo.setStreak({ current: 4, longest: 6, lastDay: '2026-10-04' });

      await ensureBaseline(repo, steps, at(5, 7), baselineIds);

      const [event] = await repo.listEvents();
      expect(event).toMatchObject({
        completedSteps: ['lesson:u01.l1', 'lesson:u01.l2'],
        xpByDay: { '2026-10-03': 10 },
        lessonBest: { 'u01.l1': { bestAccuracy: 0.8, completedAt: at(3, 10).toISOString() } },
        streak: { current: 4, longest: 6, lastDay: '2026-10-04' },
      });
      expect(Object.keys((event as { cards: object }).cards)).toEqual(['w.a']);
      expect([...(await repo.getCompletedSteps())]).toEqual([
        ['lesson:u01.l1', { completedAt: at(5, 7).toISOString(), bestAccuracy: 0.8 }],
        ['lesson:u01.l2', { completedAt: at(5, 7).toISOString(), bestAccuracy: 0 }],
      ]);
      expect(await loadNextIndex(repo, steps)).toBe(2);
    });

    it('is idempotent: a second start writes nothing, also after more sessions', async () => {
      await seedLegacy('all');
      await ensureBaseline(repo, steps, at(5, 7), baselineIds);
      expect((await ensureBaseline(repo, steps, at(5, 8), () => idN(101))).written).toBe(false);

      await play(lesson('u01.l1'), summary(), at(5, 9));
      expect((await ensureBaseline(repo, steps, at(5, 10), () => idN(102))).written).toBe(false);

      expect((await repo.listEvents({ types: ['baseline'] })).map((e) => e.id)).toEqual([idN(100)]);
    });

    it('never baselines a fresh install that has already played: its own events are the log', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good']] }), at(5, 8)); // fills the legacy tables AND the log

      expect((await ensureBaseline(repo, steps, at(6, 8), baselineIds)).written).toBe(false);
      expect(await repo.listEvents({ types: ['baseline'] })).toEqual([]);
    });

    it('does not leave a half-written baseline when it fails, and succeeds on the next start', async () => {
      await seedLegacy('all');
      const broken = failing('upsertCompletedStep');

      await expect(ensureBaseline(broken, steps, at(5, 7), baselineIds)).rejects.toThrow('upsertCompletedStep failed');
      expect(await repo.countEvents()).toBe(0);
      expect((await repo.getCompletedSteps()).size).toBe(0);

      expect((await ensureBaseline(repo, steps, at(5, 7), baselineIds)).written).toBe(true);
      expect(await repo.countEvents()).toBe(1);
    });

    it('reports what it had to leave out and still writes a valid baseline', async () => {
      await repo.upsertCards([{ itemId: 'w.broken', card: { due: 'nope' } as unknown as CardJson }]);
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });

      const out = await ensureBaseline(repo, steps, at(5, 7), baselineIds);

      expect(out).toEqual({ written: true, dropped: ['card:w.broken'] });
      expect(SyncEvent.safeParse((await repo.listEvents())[0]).success).toBe(true);
    });

    it('starts over after a reset: the next start finds no legacy data and writes no baseline', async () => {
      await seedLegacy('all');
      await ensureBaseline(repo, steps, at(5, 7), baselineIds);
      await repo.resetAll();

      expect(await repo.countEvents()).toBe(0);
      expect((await ensureBaseline(repo, steps, at(6, 7), () => idN(101))).written).toBe(false);
    });
  });

  describe('loadNextIndex (BUG-09)', () => {
    it('is 0 on a fresh install', async () => {
      expect(await loadNextIndex(repo, steps)).toBe(0);
    });

    it('does not move when a lesson is inserted before the learner, and does not read the legacy row', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      await repo.setPath({ nextIndex: 0, includeSection0: true }); // a stale or corrupt legacy row is ignored

      const withInsert: PathStep[] = [{ kind: 'lesson', lessonId: 'u00.l1' }, ...steps];

      expect(await loadNextIndex(repo, steps)).toBe(2);
      expect(await loadNextIndex(repo, withInsert)).toBe(3); // the same learner position (checkpoint:u01), one index later
      expect(withInsert[3]).toEqual(steps[2]);
    });

    it('is the end of the path when every step is done, and survives steps that were removed from the course', async () => {
      for (const [i, step] of steps.entries()) {
        await play(step.kind === 'lesson' ? lesson(step.lessonId) : { kind: 'checkpoint', unitId: step.unitId }, summary(), at(5, 8 + i));
      }
      expect(await loadNextIndex(repo, steps)).toBe(steps.length);
      expect(await loadNextIndex(repo, steps.slice(0, 1))).toBe(1); // the learner's furthest step no longer exists: the rest still counts
    });
  });
});
