import { lessonXp, newCard, review, reviewXp, stepIdOf, type SessionSummary } from '@app/core';
import { SyncEvent } from '@app/sync-protocol';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath } from '../content';
import { useAppStore } from './index';
import { getRepo } from './helpers';

/*
 * The store wired to the real web repo (in-memory fallback) and the real course path: init (baseline, path from
 * step ids), the three record* actions, reset. What the unit tests of `persist.ts` check per function is checked
 * here as the app drives it.
 */

const steps = buildPath(true);
const store = () => useAppStore.getState();
const repo = () => getRepo();

const day1 = new Date('2026-10-05T08:00:00.000Z');
const day2 = new Date('2026-10-06T08:00:00.000Z');

function summary(over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: ['w.new'],
    itemGrades: [{ itemId: 'w.new', grade: 'good' }],
    graded: 3,
    firstTryCorrect: 3,
    ...over,
  };
}

function lessonAt(index: number): string {
  const step = steps[index];
  if (step?.kind !== 'lesson') throw new Error(`step ${index} is not a lesson`);
  return step.lessonId;
}

const firstCheckpoint = steps.findIndex((s) => s.kind === 'checkpoint');

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

describe('init', () => {
  it('on a fresh install writes nothing and starts at the first step', async () => {
    await store().init();

    expect(store().ready).toBe(true);
    expect(store().path).toEqual({ nextIndex: 0 });
    expect(store().steps).toEqual(steps);
    expect(await repo().countEvents()).toBe(0);
  });

  it('on an install from before the event log writes one baseline, and the path comes from step ids', async () => {
    const r = repo();
    const card = review(newCard(day1), 'good', day1);
    await r.upsertCards([{ itemId: 'w.old', card }]);
    await r.appendXp({ amount: 25, source: 'lesson', localDay: '2026-10-04' });
    await r.setStreak({ current: 1, longest: 1, lastDay: '2026-10-04' });
    await r.recordLessonCompletion({ lessonId: lessonAt(0), accuracy: 0.9, now: day1 });
    await r.setPath({ nextIndex: 7, includeSection0: true });

    await store().init();

    expect(store().path.nextIndex).toBe(7);
    const events = await r.listEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'baseline',
      completedSteps: steps.slice(0, 7).map(stepIdOf),
      xpByDay: { '2026-10-04': 25 },
      streak: { current: 1, longest: 1, lastDay: '2026-10-04' },
      lessonBest: { [lessonAt(0)]: { bestAccuracy: 0.9 } },
    });
    expect((events[0] as { cards: Record<string, unknown> }).cards).toEqual({ 'w.old': card });
    expect(SyncEvent.safeParse(events[0]).success).toBe(true);
    expect([...(await r.getCompletedSteps()).keys()]).toEqual(steps.slice(0, 7).map(stepIdOf).sort());

    // The UI numbers are the caches, untouched.
    expect(store().totalXp).toBe(25);
    expect(store().learnedCount).toBe(1);
  });

  it('is idempotent, and never reads the legacy path index again', async () => {
    await repo().setPath({ nextIndex: 5, includeSection0: true });
    await repo().appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-04' });
    await store().init();
    const [baseline] = await repo().listEvents();

    await repo().setPath({ nextIndex: 0, includeSection0: true }); // stale / corrupt legacy row
    await store().init();
    await store().init();

    expect(store().path.nextIndex).toBe(5);
    expect(await repo().listEvents()).toEqual([baseline]);
  });

  it('shows the retry screen when the baseline cannot be written, and recovers on retry', async () => {
    await repo().setPath({ nextIndex: 5, includeSection0: true });
    const original = repo().appendEvent;
    repo().appendEvent = async () => {
      throw new Error('disk full');
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await store().init();

    expect(store().ready).toBe(false);
    expect(store().initError).toBe('disk full');
    expect(await repo().countEvents()).toBe(0); // nothing half-written

    repo().appendEvent = original;
    warn.mockRestore();
    await store().init();
    expect(store().ready).toBe(true);
    expect(store().initError).toBeUndefined();
    expect(await repo().countEvents()).toBe(1);
  });
});

describe('recordLessonResult', () => {
  it('completes the next step: one event, the caches, and the path in the store', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(1);
    expect(store().todayXp).toBe(15);
    expect(store().totalXp).toBe(15);
    expect(store().learnedCount).toBe(1);
    expect(store().lessonProgress[lessonAt(0)]).toMatchObject({ bestAccuracy: 1 });
    expect(store().streak).toMatchObject({ current: 1, lastDay: '2026-10-05' });
    expect(await repo().getPath()).toEqual({ nextIndex: 1, includeSection0: true });
    const events = await repo().listEvents();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'session',
      sessionKind: 'lesson',
      stepId: stepIdOf(steps[0]!),
      completedStep: true,
      localDay: '2026-10-05',
      xp: 15,
      accuracy: 1,
      reviews: [{ itemId: 'w.new', grade: 'good', at: day1.toISOString() }],
      newItems: ['w.new'],
    });
    expect(SyncEvent.safeParse(events[0]).success).toBe(true);

    // It survives a restart.
    useAppStore.setState({ ready: false });
    await store().init();
    expect(store().path.nextIndex).toBe(1);
  });

  it('ignores a wrong stepIndex: the step is the lesson that was played', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 5, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(1);
    expect(((await repo().listEvents())[0] as { stepId: string }).stepId).toBe(stepIdOf(steps[0]!));
  });

  it('does not move the path on a replay, and keeps counting the XP', async () => {
    await store().init();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ accuracy: 0.5, xp: 10 }), now: day1 });

    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ accuracy: 1, xp: 15 }), now: day2 });

    expect(store().path.nextIndex).toBe(1);
    expect(store().totalXp).toBe(25);
    expect(store().lessonProgress[lessonAt(0)]).toMatchObject({ bestAccuracy: 1 });
    expect([...(await repo().getCompletedSteps())]).toEqual([[stepIdOf(steps[0]!), { completedAt: day1.toISOString(), bestAccuracy: 1 }]]);
    expect(await repo().countEvents()).toBe(2);
  });

  it('does not complete a lesson that is still locked', async () => {
    await store().init();

    await store().recordLessonResult({ lessonId: lessonAt(3), stepIndex: 3, result: summary(), now: day1 });

    expect(store().path.nextIndex).toBe(0);
    expect((await repo().getCompletedSteps()).size).toBe(0);
    expect(await repo().countEvents()).toBe(1);
  });

  it('is all or nothing: a failure leaves the database and the store as they were, and the retry works', async () => {
    await store().init();
    const original = repo().appendEvent;
    repo().appendEvent = async () => {
      throw new Error('boom');
    };

    await expect(store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 })).rejects.toThrow('boom');

    expect(store().path.nextIndex).toBe(0);
    expect(store().totalXp).toBe(0);
    expect(await repo().totalXp()).toBe(0);
    expect(await repo().countCards()).toBe(0);
    expect(await repo().getLessonProgress()).toEqual([]);
    expect(await repo().getStreak()).toEqual({ current: 0, longest: 0, lastDay: null });
    expect(await repo().getPath()).toEqual({ nextIndex: 0, includeSection0: true });

    repo().appendEvent = original;
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });
    expect(store().path.nextIndex).toBe(1);
    expect(await repo().countEvents()).toBe(1);
  });
});

describe('recordCheckpointResult', () => {
  it('completes the unit checkpoint by its unit id, with accuracy XP', async () => {
    expect(firstCheckpoint).toBeGreaterThan(0);
    await repo().setPath({ nextIndex: firstCheckpoint, includeSection0: true });
    await repo().appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-01' }); // legacy data, so a baseline marks the lessons before it done
    await store().init();
    expect(store().path.nextIndex).toBe(firstCheckpoint);
    const checkpoint = steps[firstCheckpoint]!;
    if (checkpoint.kind !== 'checkpoint') throw new Error('not a checkpoint');

    await store().recordCheckpointResult({
      unitId: checkpoint.unitId,
      stepIndex: firstCheckpoint,
      result: summary({ accuracy: 0.9, xp: 999, newItemsLearned: [], itemGrades: [{ itemId: 'w.new', grade: 'hard' }] }),
      now: day1,
    });

    expect(store().path.nextIndex).toBe(firstCheckpoint + 1);
    expect(store().todayXp).toBe(lessonXp({ accuracy: 0.9, speakCount: 0 }));
    const events = await repo().listEvents({ types: ['session'] });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ sessionKind: 'checkpoint', stepId: stepIdOf(checkpoint), completedStep: true, xp: lessonXp({ accuracy: 0.9, speakCount: 0 }) });
    expect(await repo().getLessonProgress()).toEqual([]);
  });
});

describe('recordReviewResult', () => {
  it('grades only items that have a card, earns review XP, and does not touch the path', async () => {
    await store().init();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary({ itemGrades: [{ itemId: 'w.has_card', grade: 'good' }], newItemsLearned: [] }), now: day1 });

    await store().recordReviewResult({
      lessonId: 'review.2026-10-06',
      result: summary({ itemGrades: [{ itemId: 'w.has_card', grade: 'again' }, { itemId: 'w.never_taught', grade: 'good' }], newItemsLearned: [] }),
      now: day2,
    });

    expect(store().path.nextIndex).toBe(1);
    expect(store().totalXp).toBe(15 + reviewXp());
    expect(store().learnedCount).toBe(1);
    expect(store().streak).toMatchObject({ current: 2, lastDay: '2026-10-06' });
    const events = await repo().listEvents();
    expect(events.at(-1)).toMatchObject({ sessionKind: 'review', completedStep: false, xp: reviewXp(), reviews: [{ itemId: 'w.has_card', grade: 'again' }] });
    expect(Object.keys(events.at(-1)!)).not.toContain('stepId');
    expect(Object.keys(await repo().getCards())).toEqual(['w.has_card']);
  });
});

describe('resetProgress', () => {
  it('clears the event log and the steps, and keeps the device id', async () => {
    await store().init();
    const { deviceId } = await repo().getSyncState();
    await store().recordLessonResult({ lessonId: lessonAt(0), stepIndex: 0, result: summary(), now: day1 });

    await store().resetProgress();

    expect(await repo().countEvents()).toBe(0);
    expect((await repo().getCompletedSteps()).size).toBe(0);
    expect((await repo().getSyncState()).deviceId).toBe(deviceId);
    expect(store().path).toEqual({ nextIndex: 0 });
    expect(store().totalXp).toBe(0);

    await store().init(); // nothing left to baseline
    expect(await repo().countEvents()).toBe(0);
    expect(store().path.nextIndex).toBe(0);
  });
});
