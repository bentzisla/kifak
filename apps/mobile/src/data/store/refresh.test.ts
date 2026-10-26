import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  introducedByLesson,
  isGraded,
  isMastered,
  isReviewableItem,
  MAX_UNSEEN_DAYS,
  newCard,
  review,
  submit,
  testedItems,
  type CardJson,
  type PathStep,
  type SessionSummary,
} from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, course, getLesson, lexicon } from '../content';
import { loadSectionRefreshes } from '../persist';
import { buildReview } from './buildReview';
import { getRepo } from './helpers';
import { useAppStore } from './index';
import { finishedSectionId, sectionRefreshItems, sectionRefreshState } from './refresh';
import { gateBeforeStep } from './routeGate';

/*
 * The section refresh gate (ADR 0009 §3, amended 2026-10-10) as the store feeds it, over the real course. Regression:
 * the gate was inferred from "at least 5 unused items", so with 1-4 unused items (and after one 15-item session
 * had brought the count below 5) the next section opened without a refresh; and nothing recorded that the refresh
 * was done, so it depended on the cards alone.
 */

const steps = buildPath(false);
const sections = course.course.sections.filter((s) => s.id !== 0);
const first = sections[0]!;
const second = sections[1]!;
const unitOf = (step: PathStep) => (step.kind === 'lesson' ? step.lessonId.split('.')[0]! : step.unitId);
const inSection = (step: PathStep, section: { units: { id: string }[] }) => section.units.some((u) => u.id === unitOf(step));
/** The first step of section 2: the learner stands on the boundary of section 1 there. */
const boundary = steps.findIndex((s) => inSection(s, second));
const lastOfFirst = steps[boundary - 1]!;
const lastStepId = lastOfFirst.kind === 'checkpoint' ? `checkpoint:${lastOfFirst.unitId}` : `lesson:${lastOfFirst.lessonId}`;

const t0 = new Date('2026-05-01T08:00:00Z');
const in20Days = new Date(t0.getTime() + 20 * 86_400_000);
const learned = (when: Date): CardJson => review(newCard(when), 'good', when);
/** Cards for the first `n` reviewable items taught by the lessons of section 1, learned at `t0`. */
const taughtItems = steps
  .filter((s): s is Extract<PathStep, { kind: 'lesson' }> => s.kind === 'lesson' && inSection(s, first))
  .flatMap((s) => getLesson(s.lessonId)?.newItems ?? [])
  .filter((id) => isReviewableItem(lexicon[id]!));
/** The last section that has steps (the course lists sections whose units are not written yet). */
const lastWithSteps = sections.find((s) => inSection(steps[steps.length - 1]!, s))!;
const cardsOf = (n: number): Record<string, CardJson> => Object.fromEntries(taughtItems.slice(0, n).map((id) => [id, learned(t0)]));
/** Every lesson of section 1 completed at `t0`, so the authored exercises can be used in a review. */
const lessonProgress = Object.fromEntries(
  steps.filter((s) => s.kind === 'lesson' && inSection(s, first)).map((s) => [(s as { lessonId: string }).lessonId, { lessonId: (s as { lessonId: string }).lessonId, bestAccuracy: 1, completedAt: t0.toISOString() }]),
);

const state = (nextIndex: number, n: number, sectionRefreshes: Record<string, string> = {}) =>
  ({ steps, path: { nextIndex }, cards: cardsOf(n), lessonProgress, sectionRefreshes });

describe('section refresh (ADR 0009 §3)', () => {
  it('a section is finished only at its boundary, and at the end of the path', () => {
    expect(finishedSectionId(steps, 0)).toBeUndefined();
    expect(finishedSectionId(steps, boundary - 1)).toBeUndefined();
    expect(finishedSectionId(steps, boundary)).toBe(first.id);
    expect(finishedSectionId(steps, boundary + 1)).toBeUndefined();
    expect(finishedSectionId(steps, steps.length)).toBe(lastWithSteps.id);
  });

  it('is required at the boundary for any number of unused items, and never in the middle of a section', () => {
    expect(sectionRefreshItems(state(boundary, 12), in20Days)).toHaveLength(12);
    expect(sectionRefreshItems(state(boundary, 1), in20Days)).toHaveLength(1); // regression: 1-4 items passed silently
    expect(sectionRefreshState(state(boundary, 1), in20Days).gate).toMatchObject({ kind: 'refresh', sectionId: first.id, stepId: lastStepId, count: 1 });
    expect(sectionRefreshItems(state(boundary - 1, 30), in20Days)).toEqual([]);
    expect(sectionRefreshItems(state(boundary, 30), t0)).toEqual([]); // everything just used
  });

  it('lists only items a review can build an exercise for, so the gate never closes on nothing', () => {
    const cards = { ...cardsOf(12), 'w.not_in_any_lesson': learned(t0) };
    const items = sectionRefreshItems({ ...state(boundary, 0), cards }, in20Days);
    expect(items).toHaveLength(12);
    expect(items).not.toContain('w.not_in_any_lesson');
    expect(sectionRefreshState({ ...state(boundary, 0), cards: { 'w.not_in_any_lesson': learned(t0) } }, in20Days).gate).toEqual({ kind: 'open' });
  });

  it('opens once the refresh of this section is recorded, and only this section', () => {
    expect(sectionRefreshState(state(boundary, 12, { [lastStepId]: t0.toISOString() }), in20Days).gate).toEqual({ kind: 'open' });
    expect(sectionRefreshState(state(boundary, 12, { 'checkpoint:u99': t0.toISOString() }), in20Days).gate).toMatchObject({ kind: 'refresh' });
  });

  it('a lesson or checkpoint route opens on Learn first only when it is the current step behind a closed gate (gateBeforeStep)', () => {
    expect(gateBeforeStep(state(boundary, 12), boundary, in20Days, 'lesson')).toBe(true);
    expect(gateBeforeStep(state(boundary, 12), boundary, in20Days, 'checkpoint')).toBe(true);
    expect(gateBeforeStep(state(boundary, 12), boundary - 2, in20Days, 'lesson')).toBe(false); // a replay of a done step
    expect(gateBeforeStep(state(boundary, 12, { [lastStepId]: t0.toISOString() }), boundary, in20Days, 'checkpoint')).toBe(false);
  });

  it('never sends a learner who already stands inside the next section back to the boundary', () => {
    expect(sectionRefreshState(state(boundary + 1, 40), in20Days).gate).toEqual({ kind: 'open' });
  });

  describe('mastered items are not refreshed (ADR 0012 §5)', () => {
    const DAY = 86_400_000;
    /** A card the learner surely knows: stable, reviewed 8 times, last at `t0`, not due for months. */
    const mastered = (): CardJson => ({ ...newCard(t0), state: 2, stability: 60, reps: 8, lapses: 0, last_review: t0.toISOString(), due: new Date(t0.getTime() + 180 * DAY).toISOString() });
    const knownIds = taughtItems.slice(0, 6);
    const weakIds = taughtItems.slice(6, 12);
    const mixed: Record<string, CardJson> = Object.fromEntries([...knownIds.map((id) => [id, mastered()]), ...weakIds.map((id) => [id, learned(t0)])]);

    it('a boundary where every unused item is mastered opens at once', () => {
      const cards = Object.fromEntries(knownIds.map((id) => [id, mastered()]));
      for (const id of knownIds) expect(isMastered(cards[id]!, in20Days)).toBe(true);
      expect(sectionRefreshState({ ...state(boundary, 0), cards }, in20Days)).toEqual({ gate: { kind: 'open' }, items: [] });
    });

    it('the count the gate shows is exactly the items the refresh session is built around, mastered ones left out', () => {
      const s = sectionRefreshState({ ...state(boundary, 0), cards: mixed }, in20Days);
      expect(s.gate).toMatchObject({ kind: 'refresh', count: weakIds.length });
      expect([...s.items].sort()).toEqual([...weakIds].sort());
      const lesson = buildReview({ ...state(boundary, 0) }, mixed, s.items, in20Days);
      expect(lesson.reviewItems).toEqual(s.items);
      expect(lesson.exercises.length).toBeGreaterThan(0);
      // Every exercise reviews one of the listed items: nothing is built around a mastered one.
      for (const e of lesson.exercises) expect(testedItems(e, lexicon).some((id) => s.items.includes(id))).toBe(true);
    });

    it('a mastered item unseen for 60 days is due, hence refreshable again', () => {
      const later = new Date(t0.getTime() + MAX_UNSEEN_DAYS * DAY);
      const items = sectionRefreshItems({ ...state(boundary, 0), cards: mixed }, later);
      expect(items).toHaveLength(12);
      for (const id of knownIds) expect(items).toContain(id);
    });
  });
});

// ---- the whole flow through the store ----------------------------------------------------------------------------

const store = () => useAppStore.getState();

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

/** Every step of section 1 played an hour apart; returns the time right after the last one. */
async function playFirstSection(): Promise<Date> {
  await store().init();
  for (let i = 0; i < boundary; i++) {
    const st = steps[i]!;
    const now = new Date(t0.getTime() + i * 3_600_000);
    if (st.kind === 'lesson') {
      await store().recordLessonResult({ lessonId: st.lessonId, stepIndex: i, result: play(getLesson(st.lessonId)!), now });
    } else {
      const result: SessionSummary = { accuracy: 1, xp: 0, newItemsLearned: [], itemGrades: [], graded: 1, firstTryCorrect: 1, longestCorrectRun: 0 };
      await store().recordCheckpointResult({ unitId: st.unitId, stepIndex: i, result, now });
    }
  }
  expect(store().path.nextIndex).toBe(boundary);
  return new Date(t0.getTime() + boundary * 3_600_000);
}

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined });
});

describe('the section refresh in the store', { timeout: 120_000 }, () => {
  it('Continue is the refresh at the boundary; finishing it records the section and opens the next one, and the record survives a restart', async () => {
    const now = await playFirstSection();

    // At the boundary with many unused items: the only way on is the refresh.
    const gate = sectionRefreshState(store(), now).gate;
    expect(gate).toMatchObject({ kind: 'refresh', sectionId: first.id, stepId: lastStepId });
    expect(store().continueAction(now)).toMatchObject({ kind: 'refresh', sectionId: first.id });

    const lesson = (await store().startSectionRefresh(now))!;
    expect(lesson.exercises.length).toBeGreaterThan(0);
    expect(store().reviewOrigin).toEqual({ kind: 'sectionRefresh', sectionId: first.id, stepId: lastStepId });
    // Abandoning it changes nothing: the gate is still closed.
    expect(store().continueAction(now)).toMatchObject({ kind: 'refresh' });

    await store().recordReviewResult({ lessonId: lesson.id, result: play(lesson), now });
    expect(store().sectionRefreshes).toEqual({ [lastStepId]: now.toISOString() });
    expect(store().path.nextIndex).toBe(boundary); // a review never moves the path
    expect(store().continueAction(now)).toEqual({ kind: 'lesson', lessonId: (steps[boundary] as { lessonId: string }).lessonId });
    const event = (await getRepo().listEvents()).at(-1)!;
    expect(event).toMatchObject({ type: 'session', sessionKind: 'review', stepId: lastStepId, completedStep: false });

    // A restart derives the same record from the log.
    useAppStore.setState({ ready: false, sectionRefreshes: {} });
    await store().init();
    expect(store().sectionRefreshes).toEqual({ [lastStepId]: now.toISOString() });
    expect(await loadSectionRefreshes(getRepo())).toEqual({ [lastStepId]: now.toISOString() });
    expect(store().continueAction(now)).toMatchObject({ kind: 'lesson' });
  });

  it('a Practice-tab review at the boundary does not count as the refresh', async () => {
    const now = await playFirstSection();
    const lesson = (await store().startReview(now))!;
    expect(store().reviewOrigin).toEqual({ kind: 'practice' });
    await store().recordReviewResult({ lessonId: lesson.id, result: play(lesson), now });
    expect(store().sectionRefreshes).toEqual({});
    expect(store().continueAction(now)).toMatchObject({ kind: 'refresh' });
  });
});
