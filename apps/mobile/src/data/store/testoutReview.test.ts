import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  introducedByLesson,
  isGraded,
  submit,
  testedItems,
  type SessionSummary,
} from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson, lexicon } from '../content';
import { useAppStore } from './index';

/*
 * Ben's store on 1.9.28 (report of 2026-10-19): every step up to u19.l2 played, a test-out of u19 passed, then a review.
 * c.mish_rah (مش رح, introduced in u19.l3) got a card from the test-out and must not be tested before its intro card.
 */

const steps = buildPath(false);
const store = () => useAppStore.getState();
const target = steps.findIndex((st) => st.kind === 'lesson' && st.lessonId === 'u19.l3');
const t0 = new Date('2026-06-01T08:00:00.000Z');

function play(lesson: Lesson): SessionSummary {
  const ctx = { addressGender: 'm' as const, lexicon, introducedBefore: introducedByLesson(lexicon, lessonOrder(course), lesson.id) };
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false }, {});
  for (let cur = current(s); cur; cur = current(s)) {
    if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
    s = advance(s);
  }
  return finishSession(s, lesson);
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

describe('a test-out, then a review (Ben, 1.9.28)', { timeout: 120_000 }, () => {
  it('shows the intro card of an item the test-out carded before any exercise tests it', async () => {
    await store().init();
    for (let i = 0; i < target; i++) {
      const st = steps[i]!;
      const now = new Date(t0.getTime() + i * 3_600_000);
      if (st.kind === 'lesson') await store().recordLessonResult({ lessonId: st.lessonId, stepIndex: i, result: play(getLesson(st.lessonId)!), now });
      else {
        const result: SessionSummary = { accuracy: 1, xp: 0, newItemsLearned: [], itemGrades: [], graded: 1, firstTryCorrect: 1, longestCorrectRun: 0 };
        await store().recordCheckpointResult({ unitId: st.unitId, stepIndex: i, result, now });
      }
    }
    const testAt = new Date(t0.getTime() + target * 3_600_000);
    // The unit test asked مش رح and the learner got it right: the card is `good`, not `again`.
    const test: SessionSummary = { accuracy: 0.9, xp: 0, newItemsLearned: [], itemGrades: [{ itemId: 'c.mish_rah', grade: 'good' }], graded: 12, firstTryCorrect: 11, longestCorrectRun: 0 };
    await store().recordTestOutResult({ kind: 'unittest', unitId: 'u19', result: test, now: testAt });
    expect(store().cards['c.mish_rah']).toBeDefined();
    expect(store().introduced.has('c.mish_rah')).toBe(false);

    // Later, with a pile of due items: every review flavour.
    const later = new Date(testAt.getTime() + 20 * 86_400_000);
    await store().refreshDue(later);
    expect(store().introduced.has('c.mish_rah')).toBe(false);
    const reviews = [await store().startTargetedReview(['c.mish_rah'], later), await store().startReview(later)];
    for (const lesson of reviews) {
      if (!lesson) continue;
      let shown = false;
      for (const e of lesson.exercises) {
        if (e.kind === 'intro_card' && e.item === 'c.mish_rah') shown = true;
        if (e.kind !== 'intro_card' && testedItems(e, lexicon).includes('c.mish_rah')) expect(shown, `${lesson.id}: ${e.kind} before the intro card`).toBe(true);
      }
    }
  });
});
