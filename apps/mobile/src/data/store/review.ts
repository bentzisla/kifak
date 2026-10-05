import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  buildReviewLesson,
  dueItems,
  pickExtraPracticeItems,
  pickPracticeItems,
  recordActivity,
  type SessionSummary,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { course, lexicon } from '../content';
import { newId } from '../ids';
import { writeSession } from '../persist';
import { getRepo, goalFor, loadRecentXpDays, loadXpHistory, playedLessons, today } from './helpers';
import type { AppState } from './types';

export type RecordReviewInput = {
  lessonId: string;
  result: SessionSummary;
  now: Date;
};

/** The practice review: building the session and recording its result. */
export type ReviewSlice = {
  /** The synthetic lesson of the review in progress (set by `startReview`). */
  reviewLesson?: Lesson;
  /** True when the current review is "extra practice" (nothing was due). */
  reviewIsExtra: boolean;

  /**
   * Builds the review session: the most overdue due items (<= 15); when nothing is due but items were learned,
   * "extra practice" on the weakest learned items. Only items the learner has learned, tested in lessons they have
   * played. Returns undefined when nothing is learned (or no exercise exists).
   */
  startReview(now: Date): Promise<Lesson | undefined>;
  /** FSRS grades + review XP + streak day. Never advances the path. */
  recordReviewResult(input: RecordReviewInput): Promise<void>;
};

export const createReviewSlice: StateCreator<AppState, [], [], ReviewSlice> = (set, get) => ({
  reviewLesson: undefined,
  reviewIsExtra: false,

  async startReview(now) {
    const r = getRepo();
    const cards = await r.getCards();
    const states = Object.entries(cards).map(([itemId, card]) => ({ itemId, card }));
    // Clear any earlier review so a failed build can never replay a stale one.
    if (states.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const due = pickPracticeItems(states, now);
    const extra = due.length === 0;
    const picked = extra ? pickExtraPracticeItems(states) : due;
    const { steps, path, lessonProgress } = get();
    const lesson = buildReviewLesson({
      items: picked.map((p) => p.itemId),
      lessons: playedLessons(steps, path.nextIndex, lessonProgress),
      learned: new Set(Object.keys(cards)),
      lexicon,
      lessonOrder: lessonOrder(course),
      seedOrNow: now,
      day: today(now),
      enabledKinds: course.course.enabledExerciseKinds,
    });
    if (lesson.exercises.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    set({ reviewLesson: lesson, reviewIsExtra: extra, dueCount: dueItems(states, now).length, learnedCount: states.length });
    return lesson;
  },

  async recordReviewResult({ result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    await writeSession(r, {
      target: { kind: 'review' },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps: get().steps,
      includeSection0: get().prefs.includeSection0,
    });
    set({ streak });
    await get().refreshDue(now);
    const [todayXp, totalXp, recentXpDays, xpHistory, goalXp] = await Promise.all([
      r.xpOnDay(day),
      r.totalXp(),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
      goalFor(r, get().prefs.dailyGoalMinutes, now),
    ]);
    set({ todayXp, totalXp, recentXpDays, xpHistory, goalXp });
  },
});
