import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  introducedByLesson,
  isGraded,
  isReviewableItem,
  submit,
  type SessionSummary,
} from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson, lexicon } from '../content';
import { useAppStore } from './index';

/*
 * The "review first" gate of the Learn path (ADR 0009 §2) with the real course, for a learner who played every lesson up
 * to u13.l5 and comes back with everything due. Regression: frames and grammar items have no review exercise, stayed
 * due forever, filled the review's 15 places and kept the gate shut.
 */

const steps = buildPath(false);
const store = () => useAppStore.getState();
const target = steps.findIndex((st) => st.kind === 'lesson' && st.lessonId === 'u13.l5');
const t0 = new Date('2026-06-01T08:00:00.000Z');

/** Plays `lesson` through the engine with every answer right, as the player does. */
function play(lesson: Lesson): SessionSummary {
  const ctx = { addressGender: 'm' as const, lexicon, introducedBefore: introducedByLesson(lexicon, lessonOrder(course), lesson.id) };
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false }, {});
  for (let cur = current(s); cur; cur = current(s)) {
    if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
    s = advance(s);
  }
  return finishSession(s, lesson);
}

/** Every step before u13.l5 played an hour apart; returns the time `gapDays` after the last one. */
async function playUpToTarget(gapDays: number): Promise<Date> {
  await store().init();
  for (let i = 0; i < target; i++) {
    const st = steps[i]!;
    const now = new Date(t0.getTime() + i * 3_600_000);
    if (st.kind === 'lesson') {
      await store().recordLessonResult({ lessonId: st.lessonId, stepIndex: i, result: play(getLesson(st.lessonId)!), now });
    } else {
      const result: SessionSummary = { accuracy: 1, xp: 0, newItemsLearned: [], itemGrades: [], graded: 1, firstTryCorrect: 1 };
      await store().recordCheckpointResult({ unitId: st.unitId, stepIndex: i, result, now });
    }
  }
  expect(store().path.nextIndex).toBe(target);
  const now = new Date(t0.getTime() + target * 3_600_000 + gapDays * 86_400_000);
  await store().refreshDue(now);
  return now;
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

describe('the review before the next new step', () => {
  it('one finished review opens the next step, and the step after it asks for a review again', async () => {
    const now = await playUpToTarget(90);
    expect(store().continueAction().kind).toBe('review');

    const lesson = (await store().startReview(now))!;
    await store().recordReviewResult({ lessonId: lesson.id, result: play(lesson), now });

    expect(store().reviewPressure).toBeGreaterThanOrEqual(10); // most of the backlog is still due
    expect(store().continueAction()).toEqual({ kind: 'lesson', lessonId: 'u13.l5' });

    // Survives a restart of the app.
    useAppStore.setState({ ready: false, reviewedStepId: null });
    await store().init();
    await store().refreshDue(now);
    expect(store().continueAction()).toEqual({ kind: 'lesson', lessonId: 'u13.l5' });

    await store().recordLessonResult({ lessonId: 'u13.l5', stepIndex: target, result: play(getLesson('u13.l5')!), now });
    await store().refreshDue(now);
    expect(store().path.nextIndex).toBe(target + 1);
    expect(store().continueAction().kind).toBe('review');
  });

  it('every review tests the items it picked, so reviews alone bring the pressure under the gate', async () => {
    let now = await playUpToTarget(90);
    const unreviewable = Object.keys(store().cards).filter((id) => !isReviewableItem(lexicon[id]!));
    expect(unreviewable.length).toBeGreaterThan(5); // frames and grammar items are learned too

    let rounds = 0;
    while (store().reviewPressure >= 10) {
      expect(++rounds).toBeLessThan(40);
      const lesson = (await store().startReview(now))!;
      expect(lesson.reviewItems.filter((id) => unreviewable.includes(id))).toEqual([]);
      // A full session while the backlog is long: no place is lost to an item that cannot be asked.
      if (store().dueCount >= 15) expect(lesson.exercises.length).toBeGreaterThanOrEqual(10);
      const result = play(lesson);
      const graded = new Set(result.itemGrades.map((g) => g.itemId));
      expect(lesson.reviewItems.filter((id) => !graded.has(id))).toEqual([]);
      await store().recordReviewResult({ lessonId: lesson.id, result, now });
      now = new Date(now.getTime() + 5 * 60_000);
    }
    expect(store().dueCount).toBeLessThan(15);
  });
});
