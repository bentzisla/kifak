import { unitOfStep, type SessionSummary } from '@app/core';
import type { CourseBundle } from '@app/content-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { applyPacks, buildPath, course } from '../content';
import { getRepo } from './helpers';
import { useAppStore } from './index';
import { pathLineState } from './pathLine';

/* ADR 0036 §6: the extension lessons a learner chose into the path are a step of Continue; the choice is kept per device. */

const store = () => useAppStore.getState();
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

/** u01 gains an extension lesson (a copy of its first lesson, `u01.l90`) and A1 a goal on u01. */
function withExtras(): void {
  const u01 = clone(course.units.find((u) => u.id === 'u01')!) as CourseBundle['units'][number];
  u01.extras = ['l90'];
  u01.extrasData = [{ ...u01.lessonsData[0]!, id: 'u01.l90' }];
  const say = u01.lessonsData[0]!.newItems[0]!;
  applyPacks({
    core: {
      packVersion: 1,
      course: course.course,
      characters: course.characters,
      version: course.version,
      speakingGoals: [{ id: 'a1.greet', level: 'A1', he: 'לברך ולשאול מה שלום', units: ['u01'], say: [say] }],
    },
    units: [{ packVersion: 1, unit: u01 }],
  });
}

const steps = () => buildPath(false);
const afterU01 = () => steps().findIndex((s) => s.kind === 'lesson' && s.lessonId.startsWith('u02.'));

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

afterEach(() => {
  applyPacks({ units: [] });
});

describe('the in-path extension lessons', () => {
  it('Continue plays an open extension lesson of a level in the path once the goal its unit leads to is reached', () => {
    withExtras();
    useAppStore.setState({ steps: steps(), path: { nextIndex: afterU01() }, lessonProgress: {}, cards: {}, extrasInPath: ['A1'] });
    expect(store().continueAction()).toEqual({ kind: 'extra', lessonId: 'u01.l90' });
    expect(pathLineState(store()).goals.map((g) => [g.goal.id, g.state])).toEqual([['a1.greet', 'reached']]);
  });

  it('goes on to the next lesson when the level is beside the path, or the lesson was played', () => {
    withExtras();
    useAppStore.setState({ steps: steps(), path: { nextIndex: afterU01() }, lessonProgress: {}, cards: {}, extrasInPath: [] });
    expect(store().continueAction()).toEqual({ kind: 'lesson', lessonId: 'u02.l1' });
    useAppStore.setState({
      extrasInPath: ['A1'],
      lessonProgress: { 'u01.l90': { lessonId: 'u01.l90', bestAccuracy: 1, completedAt: '2026-12-05T10:00:00.000Z' } },
    });
    expect(store().continueAction()).toEqual({ kind: 'lesson', lessonId: 'u02.l1' });
  });

  it('a course without extension lessons or goals changes nothing', () => {
    // The bundled course has speaking goals (content/reference/speaking-goals.yaml): a core pack with none takes them out.
    // Its units that have extension lessons (the split units, from u39) come as packs without them.
    const withoutExtras = course.units
      .filter((u) => (u.extrasData?.length ?? 0) > 0)
      .map((u) => {
        const unit = clone(u) as CourseBundle['units'][number];
        delete unit.extras;
        delete unit.extrasData;
        return { packVersion: 1, unit };
      });
    applyPacks({
      core: { packVersion: 1, course: course.course, characters: course.characters, version: course.version, speakingGoals: [] },
      units: withoutExtras,
    });
    useAppStore.setState({ steps: steps(), path: { nextIndex: afterU01() }, lessonProgress: {}, cards: {}, extrasInPath: ['A1'] });
    expect(store().continueAction()).toEqual({ kind: 'lesson', lessonId: 'u02.l1' });
    expect(pathLineState(store())).toMatchObject({ goals: [], extensions: [], gate: { kind: 'open' } });
  });
});

describe('the device choices of the line', () => {
  it('keeps the levels in the path, and the level ends seen, across a restart', async () => {
    await store().init();
    expect(store().extrasInPath).toEqual([]);
    await store().setExtrasInPath('A2', true);
    await store().setExtrasInPath('A1', true);
    await store().setExtrasInPath('A1', false);
    await store().markLevelEndSeen('A1');
    useAppStore.setState({ extrasInPath: [], levelEndsSeen: [] });
    await store().init();
    expect(store().extrasInPath).toEqual(['A2']);
    expect(store().levelEndsSeen).toEqual(['A1']);
  });
});

describe('the level end (ADR 0036 §7)', () => {
  const summary: SessionSummary = { accuracy: 0.9, xp: 15, newItemsLearned: [], itemGrades: [], graded: 3, firstTryCorrect: 3, longestCorrectRun: 0 };
  const now = new Date('2026-12-05T10:00:00.000Z');
  const play = (index: number) => {
    const step = steps()[index]!;
    return step.kind === 'checkpoint'
      ? store().recordCheckpointResult({ unitId: step.unitId, stepIndex: index, result: summary, now })
      : store().recordLessonResult({ lessonId: step.lessonId, stepIndex: index, result: summary, now });
  };

  it('a session that completes the step closing a level names the level in its outcome; a replay does not', async () => {
    const closing = steps().findLastIndex((step) => unitOfStep(step) === 'u16');
    await getRepo().setPath({ nextIndex: closing, includeSection0: false });
    // Legacy data, so the one-time baseline marks every step before the frontier done.
    await getRepo().appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-01' });
    await store().init();
    expect(store().path.nextIndex).toBe(closing);

    expect((await play(closing - 1)).levelClosed).toBeUndefined();
    expect((await play(closing)).levelClosed).toBe('A1');
    expect((await play(closing)).levelClosed).toBeUndefined();
  });
});
