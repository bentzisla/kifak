import {
  CHECKPOINT_FAIL_XP,
  CHECKPOINT_PASS_XP,
  UNIT_TEST_PASS_SCORE,
  deriveCards,
  deriveCompletedSteps,
  deriveLessonBest,
  deriveSummary,
  newCard,
  recordActivity,
  review,
  reviewFor,
  stepIdOf,
  toLocalDay,
  unitIdOfLessonId,
  type CheckpointResult,
  type Grade,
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

import { buildPath, course, getLesson } from './content';
import { idN } from './testing/eventLogContract';
import { importanceOfId } from './importance';
import {
  TESTOUT_RUNS_KEPT,
  TESTOUT_RUNS_KEY,
  loadLessonRuns,
  loadNextIndex,
  parseLessonRuns,
  writeSession,
  writeTestOut,
  type SessionTarget,
  type TestOutWrite,
} from './persist';
import { createRepo as createNativeRepo } from './repo.native';
import { createRepo as createWebRepo } from './repo.web';
import type { ProgressRepo } from './types';

/*
 * Test-out (ADR 0008 §6) as the data layer writes it: the unit test and the checkpoint reached by the "jump ahead" offer,
 * on the real course path (unit 1 has its lessons, a catch-up lesson among them since ADR 0023, and a checkpoint; unit 9 has none).
 */

const steps: PathStep[] = buildPath(true);
const lessonsOf = (unitId: string): string[] =>
  steps.flatMap((s) => (s.kind === 'lesson' && unitIdOfLessonId(s.lessonId) === unitId ? [s.lessonId] : []));
const U1 = lessonsOf('u01'); // u01.l1 ... the unit's last lesson
const newItemsOf = (lessonId: string): string[] => [...(getLesson(lessonId)?.newItems ?? [])];
const indexOf = (step: PathStep): number => steps.findIndex((s) => stepIdOf(s) === stepIdOf(step));
const CHECKPOINT_U1 = indexOf({ kind: 'checkpoint', unitId: 'u01' });

let databases = 0;
afterEach(() => vi.unstubAllGlobals());

const at = (day: number, hour: number) => new Date(Date.UTC(2026, 9, day, hour));
const dayOf = (now: Date) => toLocalDay(now, 'UTC');
const importance = (id: string) => importanceOfId(id);

const PRODUCTION: SkillOutcome = { skill: 'production', firstTryCorrect: true, weight: 1 };
const RECOGNITION: SkillOutcome = { skill: 'recognition', firstTryCorrect: true, weight: 1 };

/** A finished lesson as `finishSession` reports it: every new item graded good. */
function lessonSummary(lessonId: string, over: Partial<SessionSummary> = {}): SessionSummary {
  const items = newItemsOf(lessonId);
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: items,
    itemGrades: items.map((itemId) => ({ itemId, grade: 'good' as const })),
    graded: 4,
    firstTryCorrect: 4,
    longestCorrectRun: 0,
    skillOutcomes: [PRODUCTION, PRODUCTION, RECOGNITION, RECOGNITION],
    ...over,
  };
}

/** A finished unit test (no new items): `accuracy` and the items it graded. */
function testSummary(accuracy: number, grades: [string, Grade][] = [], over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    accuracy,
    xp: 0,
    newItemsLearned: [],
    itemGrades: grades.map(([itemId, grade]) => ({ itemId, grade })),
    graded: 12,
    firstTryCorrect: Math.round(accuracy * 12),
    longestCorrectRun: 0,
    ...over,
  };
}

const verdict = (score: number, passed: boolean, assessed = true): CheckpointResult => ({ score, passed, assessed, missedItems: [] });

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
  ['native repo', async () => createNativeRepo(`testout-${++databases}.db`)],
])('%s', (_name, make) => {
  let repo: ProgressRepo;
  let streak: StreakState;
  let counter: number;

  beforeEach(async () => {
    repo = await make();
    streak = { current: 0, longest: 0, lastDay: null };
    counter = 0;
  });

  /** What the store does for a finished lesson. */
  async function playLesson(lessonId: string, now: Date, result: SessionSummary = lessonSummary(lessonId), on: ProgressRepo = repo) {
    const day = dayOf(now);
    streak = recordActivity(streak, day);
    const target: SessionTarget = { kind: 'lesson', lessonId };
    return writeSession(on, { target, result, now, day, eventId: idN(++counter), streak, steps, includeSection0: true });
  }

  /** What the store does for a finished test-out. */
  async function testOut(
    kind: 'unittest' | 'checkpoint',
    unitId: string,
    result: SessionSummary,
    now: Date,
    on: ProgressRepo = repo,
    extra: Partial<TestOutWrite> = {},
  ) {
    const day = dayOf(now);
    streak = recordActivity(streak, day);
    return writeTestOut(on, { kind, unitId, result, now, day, newEventId: () => idN(++counter), streak, bundle: course, steps, includeSection0: true, ...extra });
  }

  /** The learner has played the first `n` lessons of unit 1. */
  async function reach(n: number) {
    for (let i = 0; i < n; i++) await playLesson(U1[i]!, at(5, 8 + i));
  }

  const completedIds = async () => [...(await repo.getCompletedSteps()).keys()].sort();
  // ADR 0019 §4: an item the test-out did not test gets an `again` card (due at once, its intro card shown on the first review).
  const untestedCard = (itemId: string, now: Date) => review(newCard(now), 'again', now, { importance: importance(itemId) });

  /** Everything a test-out can touch, in a shape `toEqual` compares. */
  async function stateOf(r: ProgressRepo = repo) {
    return {
      cards: await r.getCards(),
      completed: [...(await r.getCompletedSteps())],
      events: await r.listEvents(),
      xp: await r.xpByDay('0000-01-01'),
      streak: await r.getStreak(),
      lessons: await r.getLessonProgress(),
      path: await r.getPath(),
      runs: await r.getKv(TESTOUT_RUNS_KEY),
    };
  }

  /** A repo whose `method` throws, to see what an interrupted write leaves behind. */
  function failing(method: keyof ProgressRepo): ProgressRepo {
    return { ...repo, [method]: async () => { throw new Error(`${method} failed`); } } as ProgressRepo;
  }

  describe('a unit test that passed', () => {
    const now = at(6, 9);

    it('completes the unit\'s remaining lessons, each with a zero-XP lesson event, and logs the test itself', async () => {
      await reach(2);
      const xpBefore = await repo.totalXp();

      const written = await testOut('unittest', 'u01', testSummary(0.9, [['c.marhaba', 'good']]), now);

      expect(written.passed).toBe(true);
      expect(written.completedLessons).toBe(U1.length - 2);
      expect(written.events.map((e) => (e.type === 'session' ? [e.sessionKind, e.stepId, e.completedStep, e.xp] : null))).toEqual([
        ...U1.slice(2).map((id) => ['lesson', `lesson:${id}`, true, 0]),
        ['unittest', 'unittest:u01', false, 15],
      ]);
      expect(written.event).toBe(written.events[U1.length - 2]);
      // The events are in the order of their ids, and every one is a valid wire event.
      const ids = written.events.map((e) => e.id);
      expect(ids).toEqual([...ids].sort());
      for (const e of written.events) expect(SyncEvent.safeParse(e).success).toBe(true);
      // The log holds them all, unsynced, after the two lessons played before.
      expect((await repo.listEvents()).map((e) => e.id)).toEqual([idN(1), idN(2), ...ids]);
      expect((await repo.listEvents({ unsyncedOnly: true })).length).toBe(2 + (U1.length - 2) + 1); // played, skipped, the test
    });

    it('marks the skipped lessons completed, moves the path past them, and gives them lesson progress at the test accuracy', async () => {
      await reach(2);

      await testOut('unittest', 'u01', testSummary(0.9), now);

      const done = await completedIds();
      for (const id of U1) expect(done).toContain(`lesson:${id}`);
      // The unit has a checkpoint: it is the next step, and the unit test does not play it for the learner.
      expect(done).not.toContain('checkpoint:u01');
      expect(await loadNextIndex(repo, steps)).toBe(CHECKPOINT_U1);
      expect((await repo.getPath()).nextIndex).toBe(CHECKPOINT_U1);
      const progress = new Map((await repo.getLessonProgress()).map((p) => [p.lessonId, p]));
      for (const id of U1.slice(2)) expect(progress.get(id)).toMatchObject({ bestAccuracy: 0.9, completedAt: now.toISOString() });
      expect(progress.get(U1[0]!)?.bestAccuracy).toBe(1); // a lesson played for real keeps its own best
    });

    it('goes past the unit when it has no checkpoint', async () => {
      const u9 = lessonsOf('u09');
      expect(u9.length).toBeGreaterThan(2);
      // Everything before unit 9 is done, and unit 9's first lesson was played.
      const before = steps.slice(0, indexOf({ kind: 'lesson', lessonId: u9[0]! }) + 1);
      for (const s of before) await repo.upsertCompletedStep(stepIdOf(s), at(1, 8).toISOString(), 1);

      const written = await testOut('unittest', 'u09', testSummary(1), now);

      expect(written.completedLessons).toBe(u9.length - 1);
      const lastLesson = indexOf({ kind: 'lesson', lessonId: u9[u9.length - 1]! });
      expect(written.nextIndex).toBe(lastLesson + 1);
      expect(steps[written.nextIndex]).toMatchObject({ kind: 'lesson' });
      expect(unitIdOfLessonId((steps[written.nextIndex] as { lessonId: string }).lessonId)).not.toBe('u09');
    });

    it('creates the cards of the skipped lessons\' new items, graded again (untested, ADR 0019 §4) for the item\'s own tier, at the time of the test', async () => {
      await reach(2);
      const skippedItems = U1.slice(2).flatMap(newItemsOf);
      for (const id of skippedItems) expect((await repo.getCards([id]))[id]).toBeUndefined();

      const written = await testOut('unittest', 'u01', testSummary(0.9), now);

      const cards = await repo.getCards(skippedItems);
      for (const id of skippedItems) expect(cards[id]).toEqual(untestedCard(id, now));
      expect(written.newCards).toBe(skippedItems.length);
      // Each lesson event carries its lesson's new items, and one `again` review per item.
      for (const [i, lessonId] of U1.slice(2).entries()) {
        const e = written.events[i]!;
        expect(e).toMatchObject({ newItems: newItemsOf(lessonId), accuracy: 0.9, localDay: dayOf(now), createdAt: now.toISOString() });
        expect(e.type === 'session' && e.reviews).toEqual(newItemsOf(lessonId).map((itemId) => ({ itemId, grade: 'again', at: now.toISOString() })));
      }
    });

    it('creates cards for the items the test tested with the test\'s own grade, and never grades such an item a second time', async () => {
      await reach(2);
      const [first, ...rest] = newItemsOf('u01.l4');

      const written = await testOut('unittest', 'u01', testSummary(0.9, [[first!, 'hard'], ['c.marhaba', 'good']]), now);

      expect((await repo.getCards([first!]))[first!]).toEqual(review(newCard(now), 'hard', now, { importance: importance(first!) }));
      const l4 = written.events[1]!;
      expect(l4.type === 'session' && l4.reviews.map((r) => r.itemId)).toEqual(rest);
      expect(l4).toMatchObject({ newItems: newItemsOf('u01.l4') }); // it still says what the lesson introduces
      const test = written.event;
      expect(test.type === 'session' && test.reviews.map((r) => [r.itemId, r.grade])).toEqual([[first, 'hard'], ['c.marhaba', 'good']]);
    });

    it('does not grade a skipped lesson\'s item that already has a card', async () => {
      await reach(2);
      const [first] = newItemsOf('u01.l3');
      const seen = review(newCard(at(5, 6)), 'easy', at(5, 6), { importance: importance(first!) });
      await repo.upsertCards([{ itemId: first!, card: seen }]);

      const written = await testOut('unittest', 'u01', testSummary(0.9), now);

      expect((await repo.getCards([first!]))[first!]).toEqual(seen);
      const l3 = written.events[0]!;
      expect(l3.type === 'session' && l3.reviews.map((r) => r.itemId)).not.toContain(first);
    });

    it('earns 15 XP once, on the day of the test, and a streak day', async () => {
      await reach(2);
      const before = await repo.totalXp();

      const written = await testOut('unittest', 'u01', testSummary(0.9), now);

      expect(written.xp).toBe(CHECKPOINT_PASS_XP);
      expect(await repo.totalXp()).toBe(before + CHECKPOINT_PASS_XP);
      expect(await repo.xpOnDay(dayOf(now))).toBe(CHECKPOINT_PASS_XP);
      expect(await repo.getStreak()).toEqual(streak);
      expect(streak.lastDay).toBe(dayOf(now));
    });

    it('passes at exactly 85% and not below it', async () => {
      await reach(2);
      expect(UNIT_TEST_PASS_SCORE).toBe(0.85);

      expect((await testOut('unittest', 'u01', testSummary(0.8499), at(6, 8))).passed).toBe(false);
      expect((await testOut('unittest', 'u01', testSummary(0.85), at(6, 9))).passed).toBe(true);
    });

    it('clears the stored lesson runs: the offer is spent', async () => {
      await reach(2);
      expect((await loadLessonRuns(repo)).length).toBe(2);

      await testOut('unittest', 'u01', testSummary(0.9), now);

      expect(await loadLessonRuns(repo)).toEqual([]);
    });

    it('leaves a unit alone that the learner has not reached: the test is logged and paid, nothing completes', async () => {
      await reach(2); // the frontier is in unit 1; unit 3 is far ahead

      const written = await testOut('unittest', 'u03', testSummary(1), now);

      expect(written.passed).toBe(true);
      expect(written.completedLessons).toBe(0);
      expect(written.events).toHaveLength(1);
      expect(written.xp).toBe(15);
      expect(await completedIds()).toEqual(U1.slice(0, 2).map((id) => `lesson:${id}`));
      expect(await loadNextIndex(repo, steps)).toBe(2);
    });

    it('with nothing left to complete it is just the test', async () => {
      await reach(U1.length);

      const written = await testOut('unittest', 'u01', testSummary(1), now);

      expect(written.completedLessons).toBe(0);
      expect(written.events).toHaveLength(1);
    });
  });

  describe('a unit test that failed', () => {
    const now = at(6, 9);

    it('writes only the test event, earns 5 XP and completes nothing: the path stays', async () => {
      await reach(2);
      const before = await stateOf();

      const written = await testOut('unittest', 'u01', testSummary(0.5), now);

      expect(written.passed).toBe(false);
      expect(written.completedLessons).toBe(0);
      expect(written.xp).toBe(CHECKPOINT_FAIL_XP);
      expect(written.events).toEqual([written.event]);
      expect(written.event).toMatchObject({ sessionKind: 'unittest', stepId: 'unittest:u01', completedStep: false, xp: 5, accuracy: 0.5 });
      const after = await stateOf();
      expect(after.completed).toEqual(before.completed);
      expect(after.lessons).toEqual(before.lessons);
      expect(after.events).toHaveLength(before.events.length + 1);
      expect(await loadNextIndex(repo, steps)).toBe(2);
      expect(await repo.totalXp()).toBe(before.xp[dayOf(at(5, 8))]! + 5);
    });

    it('grades only items that already have a card, and creates none', async () => {
      await reach(2);
      const fresh = newItemsOf('u01.l4')[0]!;

      const written = await testOut('unittest', 'u01', testSummary(0.5, [['c.marhaba', 'again'], [fresh, 'good']]), now);

      const cards = await repo.getCards(['c.marhaba', fresh]);
      expect(cards[fresh]).toBeUndefined();
      expect(cards['c.marhaba']).toEqual(
        review(review(newCard(at(5, 8)), 'good', at(5, 8), { importance: importance('c.marhaba') }), 'again', now, { importance: importance('c.marhaba') }),
      );
      expect(written.event.reviews.map((r) => [r.itemId, r.grade])).toEqual([['c.marhaba', 'again']]);
      expect(written.newCards).toBe(0);
    });

    it('clears the stored lesson runs too', async () => {
      await reach(2);

      await testOut('unittest', 'u01', testSummary(0.5), now);

      expect(await loadLessonRuns(repo)).toEqual([]);
    });
  });

  describe('a checkpoint reached by test-out', () => {
    const now = at(6, 9);

    it('a pass completes the skipped lessons AND the checkpoint, in one transaction, with the checkpoint event last', async () => {
      await reach(2);

      const written = await testOut('checkpoint', 'u01', testSummary(1, [['c.marhaba', 'good']], { checkpoint: verdict(1, true) }), now);

      expect(written.passed).toBe(true);
      expect(written.completedLessons).toBe(U1.length - 2);
      expect(written.checkpoint).toEqual(verdict(1, true));
      expect(written.events.map((e) => (e.type === 'session' ? [e.sessionKind, e.stepId, e.completedStep, e.xp] : null))).toEqual([
        ...U1.slice(2).map((id) => ['lesson', `lesson:${id}`, true, 0]),
        ['checkpoint', 'checkpoint:u01', true, CHECKPOINT_PASS_XP],
      ]);
      const ids = written.events.map((e) => e.id);
      expect(ids).toEqual([...ids].sort());
      expect(await completedIds()).toEqual([...U1.map((id) => `lesson:${id}`), 'checkpoint:u01'].sort());
      expect(written.nextIndex).toBe(CHECKPOINT_U1 + 1);
      expect(await loadNextIndex(repo, steps)).toBe(CHECKPOINT_U1 + 1);
      expect((await repo.getPath()).nextIndex).toBe(CHECKPOINT_U1 + 1);
      expect(await loadLessonRuns(repo)).toEqual([]);
    });

    it('a checkpoint\'s items keep the checkpoint\'s grade, and the skipped lessons\' other items get again cards (ADR 0019 §4)', async () => {
      await reach(2);
      const [first] = newItemsOf('u01.l5');

      await testOut('checkpoint', 'u01', testSummary(1, [[first!, 'again']], { checkpoint: verdict(1, true) }), now);

      const cards = await repo.getCards([first!, ...newItemsOf('u01.l3')]);
      expect(cards[first!]).toEqual(review(newCard(now), 'again', now, { importance: importance(first!) }));
      for (const id of newItemsOf('u01.l3')) expect(cards[id]).toEqual(untestedCard(id, now));
    });

    it('a failed try writes only the checkpoint event, earns 5 XP and completes nothing', async () => {
      await reach(2);

      const written = await testOut('checkpoint', 'u01', testSummary(0.4, [], { checkpoint: verdict(0.4, false) }), now);

      expect(written.passed).toBe(false);
      expect(written.completedLessons).toBe(0);
      expect(written.events).toHaveLength(1);
      expect(written.event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u01', completedStep: false, xp: CHECKPOINT_FAIL_XP });
      expect(await completedIds()).toEqual(U1.slice(0, 2).map((id) => `lesson:${id}`));
      expect(await loadNextIndex(repo, steps)).toBe(2);
    });

    it('an unassessed pass (mic off) skips nothing: the checkpoint stays ahead and the lessons stay to play', async () => {
      await reach(2);

      const written = await testOut('checkpoint', 'u01', testSummary(1, [], { checkpoint: verdict(1, true, false) }), now);

      expect(written.passed).toBe(false);
      expect(written.completedLessons).toBe(0);
      expect(written.events).toHaveLength(1);
      expect(written.event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u01', completedStep: false });
      expect(await completedIds()).toEqual(U1.slice(0, 2).map((id) => `lesson:${id}`));
      expect(await loadNextIndex(repo, steps)).toBe(2);
    });

    it('with every lesson done it is an ordinary checkpoint pass', async () => {
      await reach(U1.length);

      const written = await testOut('checkpoint', 'u01', testSummary(1, [], { checkpoint: verdict(1, true) }), now);

      expect(written.completedLessons).toBe(0);
      expect(written.events).toHaveLength(1);
      expect(written.event).toMatchObject({ completedStep: true });
      expect(await loadNextIndex(repo, steps)).toBe(CHECKPOINT_U1 + 1);
    });

    it('a checkpoint that is ahead of the frontier stays locked when its lessons cannot be skipped', async () => {
      // Nothing played: unit 1's first lesson is the frontier, so it IS reached; use unit 2's checkpoint instead.
      const written = await testOut('checkpoint', 'u02', testSummary(1, [], { checkpoint: verdict(1, true) }), now);

      expect(written.completedLessons).toBe(0);
      expect(written.event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u02', completedStep: false });
      expect(await completedIds()).toEqual([]);
    });
  });

  describe('all or nothing', () => {
    it.each<keyof ProgressRepo>(['recordLessonCompletion', 'appendXp', 'setStreak', 'upsertCards', 'appendEvent', 'upsertCompletedStep', 'setPath', 'setKv'])(
      'leaves the database exactly as it was when %s fails',
      async (method) => {
        await reach(2);
        const before = await stateOf();

        await expect(testOut('unittest', 'u01', testSummary(0.9, [['c.marhaba', 'good']]), at(6, 9), failing(method))).rejects.toThrow(`${method} failed`);
        expect(await stateOf()).toEqual(before);

        await expect(
          testOut('checkpoint', 'u01', testSummary(1, [['c.marhaba', 'good']], { checkpoint: verdict(1, true) }), at(6, 10), failing(method)),
        ).rejects.toThrow(`${method} failed`);
        expect(await stateOf()).toEqual(before);
      },
    );

    it('can be retried after a failure, and the retry is recorded once', async () => {
      await reach(2);
      await expect(testOut('unittest', 'u01', testSummary(0.9), at(6, 9), failing('setPath'))).rejects.toThrow();

      const written = await testOut('unittest', 'u01', testSummary(0.9), at(6, 9));

      expect(written.completedLessons).toBe(U1.length - 2);
      expect((await repo.listEvents()).filter((e) => e.type === 'session' && e.sessionKind === 'unittest')).toHaveLength(1);
    });
  });

  describe('the caches equal what the event log derives (the sync contract)', () => {
    it.each(['unittest', 'checkpoint'] as const)('after a %s test-out the log derives the same cards, steps, XP, streak and lesson bests', async (kind) => {
      await reach(2);
      const result = kind === 'checkpoint' ? testSummary(0.95, [['c.marhaba', 'easy'], [newItemsOf('u01.l4')[0]!, 'hard']], { checkpoint: verdict(0.95, true) }) : testSummary(0.9, [['c.marhaba', 'easy'], [newItemsOf('u01.l4')[0]!, 'hard']]);

      await testOut(kind, 'u01', result, at(6, 9));
      await testOut(kind, 'u01', testSummary(0.5, [['c.marhaba', 'again']], kind === 'checkpoint' ? { checkpoint: verdict(0.5, false) } : {}), at(6, 10)); // a later failed try

      const events = await repo.listEvents();
      for (const e of events) expect(SyncEvent.safeParse(e).success).toBe(true);
      expect(deriveCards(events, { reviewForItem: (id) => reviewFor(importance(id)) })).toEqual(await repo.getCards());
      expect([...deriveCompletedSteps(events)]).toEqual([...(await repo.getCompletedSteps())]);
      const log = deriveSummary(events, '2026-10-06');
      expect(log.xpByDay).toEqual(await repo.xpByDay('0000-01-01'));
      expect(log.totalXp).toBe(await repo.totalXp());
      expect(log.streak).toEqual(await repo.getStreak());
      expect(deriveLessonBest(events)).toEqual(Object.fromEntries((await repo.getLessonProgress()).map((p) => [p.lessonId, { bestAccuracy: p.bestAccuracy, completedAt: p.completedAt }])));
    });
  });

  describe('the lesson runs the offer reads', () => {
    it('a lesson appends its run (accuracy, graded, production graded) and returns the stored list', async () => {
      const written = await playLesson(U1[0]!, at(5, 8), lessonSummary(U1[0]!, { accuracy: 0.97 }));

      expect(written.lessonRuns).toEqual([{ lessonId: U1[0], accuracy: 0.97, graded: 4, productionGraded: 2 }]);
      expect(await loadLessonRuns(repo)).toEqual(written.lessonRuns);
      expect(JSON.parse((await repo.getKv(TESTOUT_RUNS_KEY))!)).toEqual(written.lessonRuns);
    });

    it('keeps the last three, oldest first', async () => {
      for (let i = 0; i < 5; i++) await playLesson(U1[i]!, at(5, 8 + i));

      expect((await loadLessonRuns(repo)).map((r) => r.lessonId)).toEqual(U1.slice(2, 5));
      expect(TESTOUT_RUNS_KEPT).toBe(3);
    });

    it('a review and a checkpoint add nothing', async () => {
      await reach(2);
      const before = await loadLessonRuns(repo);
      const day = dayOf(at(6, 8));
      streak = recordActivity(streak, day);

      const review1 = await writeSession(repo, { target: { kind: 'review' }, result: testSummary(1, [['c.marhaba', 'good']]), now: at(6, 8), day, eventId: idN(++counter), streak, steps, includeSection0: true });
      const cp = await writeSession(repo, { target: { kind: 'checkpoint', unitId: 'u01' }, result: testSummary(1), now: at(6, 9), day, eventId: idN(++counter), streak, steps, includeSection0: true });

      expect(review1.lessonRuns).toBeUndefined();
      expect(cp.lessonRuns).toBeUndefined();
      expect(await loadLessonRuns(repo)).toEqual(before);
    });

    it('a lesson summary without skill outcomes counts its graded exercises and no production', async () => {
      const { skillOutcomes: _skillOutcomes, ...bare } = lessonSummary(U1[0]!);

      const written = await playLesson(U1[0]!, at(5, 8), bare);

      expect(written.lessonRuns).toEqual([{ lessonId: U1[0], accuracy: 1, graded: 4, productionGraded: 0 }]);
    });

    it('is rolled back with the session when the session fails', async () => {
      await playLesson(U1[0]!, at(5, 8));
      const before = await repo.getKv(TESTOUT_RUNS_KEY);

      await expect(playLesson(U1[1]!, at(5, 9), lessonSummary(U1[1]!), failing('setPath'))).rejects.toThrow('setPath failed');

      expect(await repo.getKv(TESTOUT_RUNS_KEY)).toBe(before);
    });
  });
});

describe('parseLessonRuns', () => {
  const run = { lessonId: 'u01.l1', accuracy: 1, graded: 10, productionGraded: 6 };

  it('reads what was stored, oldest first, the last three', () => {
    const runs = [1, 2, 3, 4].map((n) => ({ ...run, lessonId: `u01.l${n}` }));
    expect(parseLessonRuns(JSON.stringify(runs))).toEqual(runs.slice(1));
  });

  it('never throws: a missing, truncated or hand-edited value is empty, and bad entries are dropped', () => {
    expect(parseLessonRuns(null)).toEqual([]);
    expect(parseLessonRuns('{"a":')).toEqual([]);
    expect(parseLessonRuns('{"lessonId":"u01.l1"}')).toEqual([]);
    expect(parseLessonRuns('"x"')).toEqual([]);
    expect(
      parseLessonRuns(
        JSON.stringify([
          run,
          { ...run, accuracy: 'high' },
          { ...run, accuracy: 1.5 },
          { ...run, graded: -1 },
          { ...run, productionGraded: null },
          { ...run, lessonId: '' },
          null,
          7,
        ]),
      ),
    ).toEqual([run]);
  });
});
