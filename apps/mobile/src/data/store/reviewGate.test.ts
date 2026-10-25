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
  PRACTICE_MAX_ITEMS,
  submit,
  type SessionSummary,
} from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson, lexicon } from '../content';
import { useAppStore } from './index';

/*
 * Due reviews with the real course, for a learner who played every lesson up to u13.l5 and comes back with everything
 * due. Regression: frames and grammar items have no review exercise, stayed due forever and filled the review's 15
 * places; while a due review came before the next step (ADR 0009 §2, withdrawn) that kept the path shut.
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
      const result: SessionSummary = { accuracy: 1, xp: 0, newItemsLearned: [], itemGrades: [], graded: 1, firstTryCorrect: 1, longestCorrectRun: 0 };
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

// Each test plays 60 lessons through the engine first.
describe('due reviews and the path', { timeout: 60_000 }, () => {
  it('a long backlog puts a review step inside the unit before the next lesson, and it goes away once played (ADR 0019 §2)', async () => {
    const now = await playUpToTarget(90);

    expect(store().reviewPressure).toBeGreaterThanOrEqual(15);
    const action = store().continueAction(now);
    expect(action).toMatchObject({ kind: 'review', unitId: 'u13', stepId: 'lesson:u13.l4' });
    const lesson = (await store().startReviewStep(now))!;
    expect(lesson.exercises.length).toBeGreaterThan(0);
    await store().recordReviewResult({ lessonId: lesson.id, result: play(lesson), now });
    // Recorded against the lesson it follows: that review step is done, and the next lesson opens.
    expect(store().sectionRefreshes['lesson:u13.l4']).toBeDefined();
    expect(store().continueAction(now)).toEqual({ kind: 'lesson', lessonId: 'u13.l5' });
  });

  it('every review tests the items it picked, so reviews alone clear the backlog', async () => {
    let now = await playUpToTarget(90);
    const unreviewable = Object.keys(store().cards).filter((id) => !isReviewableItem(lexicon[id]!));
    expect(unreviewable.length).toBeGreaterThan(5); // frames and grammar items are learned too

    let rounds = 0;
    while (store().reviewPressure >= 10) {
      expect(++rounds).toBeLessThan(40);
      const lesson = (await store().startReview(now))!;
      expect(lesson.reviewItems.filter((id) => unreviewable.includes(id))).toEqual([]);
      // A full session while the backlog is long: no place is lost to an item that cannot be asked. Either all 15 item
      // places are taken (a match_pairs tests several at once, so fewer exercises can cover them) or 10+ exercises.
      if (store().dueCount >= 15) expect(lesson.reviewItems.length === PRACTICE_MAX_ITEMS || lesson.exercises.length >= 10).toBe(true);
      const result = play(lesson);
      const graded = new Set(result.itemGrades.map((g) => g.itemId));
      expect(lesson.reviewItems.filter((id) => !graded.has(id))).toEqual([]);
      await store().recordReviewResult({ lessonId: lesson.id, result, now });
      now = new Date(now.getTime() + 5 * 60_000);
    }
    // Pressure is importance-weighted, so a few low-tier items may stay due (all tier 4-5 here: numbers, rare nouns); the story
    // lessons of ADR 0013 added a few, and the rewritten pilot stories of ADR 0014 review fewer items than the old ones, so a few more.
    expect(store().dueCount).toBeLessThan(25);
  });
});
