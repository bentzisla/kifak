import { advance, correctAnswerFor, createSession, current, finishSession, introducedByLesson, isGraded, isReviewableItem, newCard, review, submit, testedItems, type CardJson, type PathStep } from '@app/core';
import { lessonOrder } from '@app/content-schema';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson, lexicon } from '../content';
import { MISSED_PER_REVIEW, buildReview, missedOf, withMissed } from './buildReview';
import { reviewResultOf } from './review';

/*
 * Bug hunt 2026-11-29: a word added to a lesson the learner had already played got no card (no lesson teaches it again)
 * and so no review (a review picks cards). A review now re-teaches a few such words, intro card first.
 */

const steps: PathStep[] = buildPath(false);
const t0 = new Date('2026-05-01T08:00:00Z');
const card = (): CardJson => review(newCard(t0), 'good', t0);
const lessonSteps = steps.flatMap((s, i) => (s.kind === 'lesson' ? [{ lessonId: s.lessonId, index: i }] : []));

describe('words added to lessons already played', () => {
  const played = lessonSteps.filter((s) => s.lessonId.startsWith('u02.') || s.lessonId.startsWith('u01.'));
  const last = played[played.length - 1]!;
  const all = [...new Set(played.flatMap((s) => getLesson(s.lessonId)?.newItems ?? []))].filter((id) => lexicon[id]);
  const ids = all.filter((id) => isReviewableItem(lexicon[id]!));
  // Four words of the played lessons "added later": no card, never introduced.
  const missed = ids.filter((id) => lexicon[id]!.kind === 'word').slice(-4);
  const cards = Object.fromEntries(all.filter((id) => !missed.includes(id)).map((id) => [id, card()]));
  const introduced = new Set(all.filter((id) => !missed.includes(id)));
  const lessonProgress = Object.fromEntries(played.map((s) => [s.lessonId, { lessonId: s.lessonId, bestAccuracy: 1, completedAt: t0.toISOString() }]));
  const state = { steps, path: { nextIndex: last.index + 1 }, lessonProgress, introduced } as never;

  it('has the setup', () => {
    expect(missed).toHaveLength(4);
  });

  it('finds them, in path order', () => {
    expect(missedOf(state, cards)).toEqual(missed);
    expect(missedOf({ ...(state as object), introduced: new Set(all) } as never, cards)).toEqual([]);
  });

  it(`puts up to ${MISSED_PER_REVIEW} of them first, re-taught with their intro card, and records them as introduced`, () => {
    const due = ids.filter((id) => cards[id]).slice(0, 12);
    const items = withMissed(state, cards, due, t0);
    const taken = items.filter((id) => missed.includes(id));
    expect(taken.length).toBeGreaterThan(0);
    expect(taken.length).toBeLessThanOrEqual(MISSED_PER_REVIEW);
    expect(items.slice(0, taken.length)).toEqual(taken);
    expect(items.length).toBeLessThanOrEqual(15);

    const lesson = buildReview(state, cards, items, t0);
    const shown = new Set<string>();
    for (const e of lesson.exercises) {
      if (e.kind === 'intro_card') shown.add(e.item);
      else for (const id of testedItems(e, lexicon)) if (missed.includes(id)) expect(shown.has(id), `${id} tested before its card`).toBe(true);
    }
    for (const id of taken) {
      expect(shown.has(id)).toBe(true);
      expect(lesson.newItems).toContain(id);
    }
  });

  // Ben's report on بنك (2026-12-10, "I get this exercise endlessly"): the review route cleared `newItemsLearned`, so the save
  // dropped the missed words' grades (`allowNew` was empty) and never recorded them as introduced: every review re-taught them.
  it('a review answered right records the missed words it taught (their grades, and as introduced)', () => {
    const items = withMissed(state, cards, ids.filter((id) => cards[id]).slice(0, 12), t0);
    const taken = items.filter((id) => missed.includes(id));
    const lesson = buildReview(state, cards, items, t0);
    const ctx = { addressGender: 'm' as const, lexicon, introducedBefore: introducedByLesson(lexicon, lessonOrder(course), lesson.id) };
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    while (current(s)) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
      s = advance(s);
    }
    const result = reviewResultOf(finishSession(s, lesson));
    expect(taken.length).toBeGreaterThan(0);
    for (const id of taken) {
      expect(result.newItemsLearned).toContain(id);
      expect(result.itemGrades.map((g) => g.itemId)).toContain(id);
    }
  });

  it('leaves the items alone when nothing was missed', () => {
    const due = ids.filter((id) => cards[id]).slice(0, 12);
    expect(withMissed({ ...(state as object), introduced: new Set(all) } as never, cards, due, t0)).toEqual(due);
  });
});
