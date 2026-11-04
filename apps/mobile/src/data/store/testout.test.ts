import {
  CHECKPOINT_FAIL_XP,
  CHECKPOINT_PASS_XP,
  buildUnitTest,
  stepIdOf,
  unitIdOfLessonId,
  unitTestLessonId,
  type CheckpointResult,
  type Grade,
  type PathStep,
  type SessionSummary,
  type SkillOutcome,
} from '@app/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson } from '../content';
import { TESTOUT_RUNS_KEY, loadLessonRuns } from '../persist';
import { activateStore, configureStores, repoOfStore, storeIdOf, getRepo, PRIMARY_STORE } from '../stores';
import { fakeLocalStorage } from '../testing/fakeLocalStorage';
import { useAppStore } from './index';
import { loadStoreState } from './load';

/*
 * The "jump ahead" offer and test-out as the store drives them (ADR 0008 §6): the recent lesson plays (kept per store),
 * the offer they make, and recording a unit test or a test-out checkpoint. The data-layer rules are in
 * `persist.testout.test.ts`; this checks the store state around them.
 */

const steps: PathStep[] = buildPath(false);
const store = () => useAppStore.getState();
const repo = () => getRepo();
const lessonsOf = (unitId: string): string[] =>
  steps.flatMap((s) => (s.kind === 'lesson' && unitIdOfLessonId(s.lessonId) === unitId ? [s.lessonId] : []));
const U1 = lessonsOf('u01');
const indexOf = (step: PathStep): number => steps.findIndex((s) => stepIdOf(s) === stepIdOf(step));
const CHECKPOINT_U1 = indexOf({ kind: 'checkpoint', unitId: 'u01' });

const day1 = new Date('2026-10-05T08:00:00.000Z');
const day2 = new Date('2026-10-06T08:00:00.000Z');
/** Four days on: every card a first `good` made is due (no FSRS short-term steps, decision D1). */
const day4 = new Date('2026-10-09T08:00:00.000Z');
const hour = (base: Date, h: number) => new Date(base.getTime() + h * 3_600_000);

const PRODUCTION: SkillOutcome = { skill: 'production', firstTryCorrect: true, weight: 1 };
const RECOGNITION: SkillOutcome = { skill: 'recognition', firstTryCorrect: true, weight: 1 };

/** A finished lesson that qualifies for the offer: perfect, and half of what it graded was production. */
function lessonSummary(lessonId: string, over: Partial<SessionSummary> = {}): SessionSummary {
  const items = getLesson(lessonId)!.newItems;
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: [...items],
    itemGrades: items.map((itemId) => ({ itemId, grade: 'good' as const })),
    graded: 4,
    firstTryCorrect: 4,
    longestCorrectRun: 0,
    skillOutcomes: [PRODUCTION, PRODUCTION, RECOGNITION, RECOGNITION],
    ...over,
  };
}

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

const verdict = (score: number, passed: boolean): CheckpointResult => ({ score, passed, assessed: true, missedItems: [] });

async function playLesson(lessonId: string, now: Date, over: Partial<SessionSummary> = {}) {
  return store().recordLessonResult({ lessonId, stepIndex: indexOf({ kind: 'lesson', lessonId }), result: lessonSummary(lessonId, over), now });
}

const runIds = () => store().recentLessonRuns.map((r) => r.lessonId);

beforeEach(async () => {
  vi.stubGlobal('localStorage', fakeLocalStorage());
  configureStores();
  useAppStore.setState({ ready: false, initError: undefined });
  await store().init();
});

afterEach(() => {
  configureStores();
  vi.unstubAllGlobals();
});

describe('recentLessonRuns', () => {
  it('starts empty, gets one run per finished lesson, and keeps the last three, in the store and in the repo', async () => {
    expect(store().recentLessonRuns).toEqual([]);

    for (const [i, id] of U1.slice(0, 4).entries()) await playLesson(id, hour(day1, i));

    expect(runIds()).toEqual(U1.slice(1, 4));
    expect(store().recentLessonRuns[0]).toEqual({ lessonId: U1[1], accuracy: 1, graded: 4, productionGraded: 2 });
    expect(await loadLessonRuns(repo())).toEqual(store().recentLessonRuns);
  });

  it('comes back with init (a restart)', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));
    useAppStore.setState({ recentLessonRuns: [] });

    await store().init();

    expect(runIds()).toEqual([U1[0], U1[1]]);
  });

  it('belongs to a store: another account on the device has its own, and each comes back when its store is shown again', async () => {
    const other = storeIdOf('0199c3a0-aaaa-7000-8000-00000000000a');
    await playLesson(U1[0]!, day1);
    const primaryRuns = store().recentLessonRuns;
    expect(primaryRuns).toHaveLength(1);

    await activateStore(other);
    useAppStore.setState(await loadStoreState(getRepo(), day2));
    expect(store().recentLessonRuns).toEqual([]);
    await playLesson(U1[0]!, day2);
    await playLesson(U1[1]!, hour(day2, 1));
    expect(runIds()).toEqual([U1[0], U1[1]]);

    await activateStore(PRIMARY_STORE);
    useAppStore.setState(await loadStoreState(getRepo(), day2));
    expect(store().recentLessonRuns).toEqual(primaryRuns);
    expect(JSON.parse((await repoOfStore(other).getKv(TESTOUT_RUNS_KEY))!)).toHaveLength(2);
    expect(JSON.parse((await repoOfStore(PRIMARY_STORE).getKv(TESTOUT_RUNS_KEY))!)).toHaveLength(1);
  });

  it('is not changed by a review or a checkpoint', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));
    const before = store().recentLessonRuns;

    await store().recordReviewResult({ lessonId: 'review.2026-10-06', result: testSummary(1, [['c.marhaba', 'good']]), now: day2 });
    await store().recordCheckpointResult({ unitId: 'u01', stepIndex: CHECKPOINT_U1, result: testSummary(1, [], { checkpoint: verdict(1, true) }), now: hour(day2, 1) });

    expect(store().recentLessonRuns).toEqual(before);
    expect(await loadLessonRuns(repo())).toEqual(before);
  });

  it('is cleared by a reset', async () => {
    await playLesson(U1[0]!, day1);

    await store().resetProgress();

    expect(store().recentLessonRuns).toEqual([]);
    expect(await loadLessonRuns(repo())).toEqual([]);
  });
});

describe('testOutOfferNow', () => {
  it('has no offer after one good lesson, and offers the unit\'s checkpoint after two', async () => {
    await playLesson(U1[0]!, day1);
    expect(await store().testOutOfferNow()).toBeNull();

    await playLesson(U1[1]!, hour(day1, 1));
    const offer = await store().testOutOfferNow();

    expect(offer).toMatchObject({ unitId: 'u01', target: { kind: 'checkpoint', unitId: 'u01' } });
    expect(offer!.skips.map((s) => stepIdOf(s))).toEqual(U1.slice(2).map((id) => `lesson:${id}`));
  });

  it('has none when the second lesson was not good enough, or was mostly recognition', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1), { accuracy: 0.9 });
    expect(await store().testOutOfferNow()).toBeNull();

    await playLesson(U1[2]!, hour(day1, 2), { skillOutcomes: [PRODUCTION, RECOGNITION, RECOGNITION, RECOGNITION] });
    expect(await store().testOutOfferNow()).toBeNull();
  });

  it('offers the unit test instead of the checkpoint when the mic is off', async () => {
    await store().updatePrefs({ micOn: false });
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));

    expect(await store().testOutOfferNow()).toMatchObject({ unitId: 'u01', target: { kind: 'unittest', unitId: 'u01' } });
  });

  it('offers the unit test where the unit has no checkpoint', async () => {
    const u9 = lessonsOf('u09');
    const before = steps.slice(0, indexOf({ kind: 'lesson', lessonId: u9[0]! }));
    for (const s of before) await repo().upsertCompletedStep(stepIdOf(s), day1.toISOString(), 1);
    await store().init();

    await playLesson(u9[0]!, day2);
    await playLesson(u9[1]!, hour(day2, 1));
    const offer = await store().testOutOfferNow();

    expect(offer).toMatchObject({ unitId: 'u09', target: { kind: 'unittest', unitId: 'u09' } });
    expect(offer!.skips).toHaveLength(u9.length - 2);
  });

  it('is gone once the unit\'s lessons are done', async () => {
    for (const [i, id] of U1.entries()) await playLesson(id, hour(day1, i));
    await playLesson(U1[3]!, hour(day1, 9));
    await playLesson(U1[4]!, hour(day1, 10));

    expect(await store().testOutOfferNow()).toBeNull();
  });
});

describe('recordTestOutResult: a unit test', () => {
  it('a pass completes the rest of the unit in the store: the path, the lesson rows, the cards and the XP', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));
    const learnedBefore = store().learnedCount;
    const xpBefore = store().totalXp;

    const outcome = await store().recordTestOutResult({ kind: 'unittest', unitId: 'u01', result: testSummary(0.9, [['c.marhaba', 'good']]), now: day2 });

    expect(outcome.testOut).toEqual({ passed: true, completedLessons: U1.length - 2 });
    expect(outcome.xp).toBe(CHECKPOINT_PASS_XP);
    expect(outcome.checkpoint).toBeUndefined();
    expect(outcome.newCards).toBe(U1.slice(2).flatMap((id) => getLesson(id)!.newItems).length);
    expect(store().path.nextIndex).toBe(CHECKPOINT_U1);
    expect(Object.keys(store().lessonProgress)).toEqual(expect.arrayContaining(U1));
    expect(store().lessonProgress[U1[4]!]?.bestAccuracy).toBe(0.9);
    expect(store().learnedCount).toBe(learnedBefore + outcome.newCards);
    expect(store().totalXp).toBe(xpBefore + CHECKPOINT_PASS_XP);
    expect(store().todayXp).toBe(CHECKPOINT_PASS_XP);
    expect(store().recentLessonRuns).toEqual([]);
    expect(await loadLessonRuns(repo())).toEqual([]);
    expect(await store().testOutOfferNow()).toBeNull();
  });

  it('a failed try earns 5 XP, leaves the path where it was and still spends the offer', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));

    const outcome = await store().recordTestOutResult({ kind: 'unittest', unitId: 'u01', result: testSummary(0.6), now: day2 });

    expect(outcome.testOut).toEqual({ passed: false, completedLessons: 0 });
    expect(outcome.xp).toBe(CHECKPOINT_FAIL_XP);
    expect(store().path.nextIndex).toBe(2);
    expect(Object.keys(store().lessonProgress).sort()).toEqual([U1[0], U1[1]].sort());
    expect(store().recentLessonRuns).toEqual([]);
  });

  it('counts a day of activity for the streak', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));

    await store().recordTestOutResult({ kind: 'unittest', unitId: 'u01', result: testSummary(0.9), now: day2 });

    expect(store().streak).toMatchObject({ current: 2, lastDay: '2026-10-06' });
  });
});

describe('recordTestOutResult: a checkpoint', () => {
  it('a pass completes the lessons and the checkpoint, and the path goes past the unit', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));

    const outcome = await store().recordTestOutResult({ kind: 'checkpoint', unitId: 'u01', result: testSummary(1, [], { checkpoint: verdict(1, true) }), now: day2 });

    expect(outcome.testOut).toEqual({ passed: true, completedLessons: U1.length - 2 });
    expect(outcome.checkpoint).toEqual(verdict(1, true));
    expect(store().path.nextIndex).toBe(CHECKPOINT_U1 + 1);
    // Continue lands on the next unit's first lesson (a review may come first when many words are due, which is not this test's business).
    expect(store().steps[store().path.nextIndex]).toEqual({ kind: 'lesson', lessonId: lessonsOf('u02')[0] });
    expect(await repo().getCompletedSteps()).toSatisfy((m: Map<string, unknown>) => m.has('checkpoint:u01') && U1.every((id) => m.has(`lesson:${id}`)));
  });

  it('a failed try keeps the path, and its verdict is in the outcome for the retry buttons', async () => {
    await playLesson(U1[0]!, day1);
    await playLesson(U1[1]!, hour(day1, 1));

    const outcome = await store().recordTestOutResult({ kind: 'checkpoint', unitId: 'u01', result: testSummary(0.4, [], { checkpoint: verdict(0.4, false) }), now: day2 });

    expect(outcome.testOut).toEqual({ passed: false, completedLessons: 0 });
    expect(outcome.checkpoint).toEqual(verdict(0.4, false));
    expect(store().path.nextIndex).toBe(2);
  });
});

describe('sessionOptionsFor a unit test', () => {
  it('gives no options at all: no levels, no warm-up, no medians, however much is due and however high a level is', async () => {
    await playLesson(U1[0]!, day1);
    useAppStore.setState({ challengeState: { ...store().challengeState, recognition: { level: 3, window: [] } } });
    const test = buildUnitTest(course, 'u01', 'seed')!;
    expect(test.id).toBe(unitTestLessonId('u01'));

    expect(store().sessionOptionsFor(test, day4)).toEqual({});
    // The same cards and levels do shape an ordinary lesson.
    const ordinary = store().sessionOptionsFor(getLesson(U1[1]!)!, day4);
    expect(ordinary.warmup!.length).toBeGreaterThan(0);
    expect(ordinary.levels).toMatchObject({ recognition: 3 });
  });
});
