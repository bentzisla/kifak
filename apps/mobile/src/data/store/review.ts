import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  EXTRA_PRACTICE_ITEMS,
  PRACTICE_MAX_ITEMS,
  buildReviewLesson,
  isDue,
  leechItems,
  pickExtraPracticeItems,
  rankByPriority,
  recordActivity,
  stepIdOf,
  testedItems,
  type CardJson,
  type SessionSummary,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { course, lexicon } from '../content';
import { importanceOfId } from '../importance';
import { newId } from '../ids';
import { writeSession } from '../persist';
import { getRepo, goalFor, loadRecentXpDays, loadXpHistory, playedLessons, reviewStatesOf, snapshotOf, statesOf, today } from './helpers';
import { outcomeOf, type SessionOutcome } from './outcome';
import { sectionRefreshItems } from './refresh';
import type { AppState } from './types';

export type RecordReviewInput = {
  lessonId: string;
  result: SessionSummary;
  now: Date;
};

/** The practice review: building the session and recording its result. */
export type ReviewSlice = {
  /** The synthetic lesson of the review in progress (set by `startReview` and `startTargetedReview`). */
  reviewLesson?: Lesson;
  /** True when the current review is "extra practice" (nothing was due). */
  reviewIsExtra: boolean;
  /**
   * The id of the path step that was next when the learner last finished a review (ADR 0009 §2): while it is still the
   * next step, it opens without another review first. Device-local (`REVIEW_GATE_KEY`).
   */
  reviewedStepId: string | null;

  /**
   * Builds the review session (ADR 0008 §2-§3): the due items most worth reviewing first, ranked by importance x how
   * likely they are forgotten (<= 15); when nothing is due but items were learned, "extra practice" on the learned items
   * that have faded most. An item with no authored exercise gets a generated one, and a leech (>= 4 lapses) is re-taught
   * (its intro card, then a recognition exercise). Only items the learner has learned, tested in lessons they have
   * played. Returns undefined when nothing is learned (or no exercise exists).
   */
  startReview(now: Date): Promise<Lesson | undefined>;
  /**
   * A review of exactly these items (the `missedItems` of a failed checkpoint), at most 15, in the order given; items
   * that have no card are left out. Sets `reviewLesson` like `startReview` (`reviewIsExtra` false) and returns it, or
   * returns undefined (and clears `reviewLesson`) when none of the items has a card or no exercise exists.
   */
  startTargetedReview(itemIds: string[], now: Date): Promise<Lesson | undefined>;
  /**
   * The section refresh (ADR 0009 §3): at the end of a section, a review of the items not used for 20 lessons or 14 days,
   * the most important first, at most 15 a session. Sets `reviewLesson` like `startReview`; returns undefined (and clears
   * `reviewLesson`) when no refresh is required here or no exercise exists.
   */
  startSectionRefresh(now: Date): Promise<Lesson | undefined>;
  /**
   * FSRS grades (each card scheduled for its importance tier) + review XP v2 (`clamp(round(items graded x accuracy), 2, 20)`)
   * + streak day. Never advances the path. Returns what the learner earned (`newCards` is always 0).
   */
  recordReviewResult(input: RecordReviewInput): Promise<SessionOutcome>;
};


/**
 * The review lesson for `items` (ids with a card, most urgent first): authored exercises from the lessons the learner
 * has played, a generated one for an item with none (ADR 0008 §3), and a leech's intro card first (ADR 0008 §2).
 */
function buildReview(state: Pick<AppState, 'steps' | 'path' | 'lessonProgress'>, cards: Record<string, CardJson>, items: readonly string[], now: Date): Lesson {
  const learned = new Set(Object.keys(cards));
  const order = lessonOrder(course);
  return buildReviewLesson({
    items,
    lessons: playedLessons(state.steps, state.path.nextIndex, state.lessonProgress),
    learned,
    lexicon,
    lessonOrder: order,
    seedOrNow: now,
    day: today(now),
    enabledKinds: course.course.enabledExerciseKinds,
    generate: { learned, stabilityOf: (id) => cards[id]?.stability, lessonOrder: order },
    leeches: new Set(leechItems(statesOf(cards)).map((s) => s.itemId)),
  });
}

/** `kv` key of `reviewedStepId`. Device-local, per store. */
export const REVIEW_GATE_KEY = 'review_gate_step';

/**
 * `buildReview` for the first `PRACTICE_MAX_ITEMS` of `ranked` that get an exercise. An item no exercise can test is
 * passed over, so it never takes the place of one that can be reviewed (and a review is never built around it).
 */
function buildReviewOfFirst(state: Pick<AppState, 'steps' | 'path' | 'lessonProgress'>, cards: Record<string, CardJson>, ranked: readonly string[], now: Date): Lesson {
  const wide = buildReview(state, cards, ranked, now);
  const tested = new Set(wide.exercises.flatMap((e) => testedItems(e, lexicon)));
  const items = ranked.filter((id) => tested.has(id)).slice(0, PRACTICE_MAX_ITEMS);
  return items.length === ranked.length ? wide : buildReview(state, cards, items, now);
}

/**
 * The store update that makes `lesson` the review in progress, with the numbers that come from `cards`; an empty lesson
 * clears the review instead, so a failed build can never replay a stale one.
 */
function reviewPatch(lesson: Lesson, cards: Record<string, CardJson>, now: Date, extra: boolean): Partial<AppState> {
  if (lesson.exercises.length === 0) return { reviewLesson: undefined };
  const { dueCount, reviewPressure, learnedCount, cardStability } = snapshotOf(cards, now);
  return { reviewLesson: lesson, reviewIsExtra: extra, dueCount, reviewPressure, learnedCount, cardStability, cards };
}

export const createReviewSlice: StateCreator<AppState, [], [], ReviewSlice> = (set, get) => ({
  reviewLesson: undefined,
  reviewIsExtra: false,
  reviewedStepId: null,

  async startReview(now) {
    const cards = await getRepo().getCards();
    const states = reviewStatesOf(cards);
    // Clear any earlier review so a failed build can never replay a stale one.
    if (states.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const due = rankByPriority(states.filter((s) => isDue(s.card, now)), now, importanceOfId);
    const extra = due.length === 0;
    const lesson = extra
      ? buildReview(get(), cards, pickExtraPracticeItems(states, EXTRA_PRACTICE_ITEMS, { importanceOf: importanceOfId, now }).map((p) => p.itemId), now)
      : buildReviewOfFirst(get(), cards, due.map((p) => p.itemId), now);
    const patch = reviewPatch(lesson, cards, now, extra);
    set(patch);
    return patch.reviewLesson;
  },

  async startTargetedReview(itemIds, now) {
    const cards = await getRepo().getCards();
    const items = [...new Set(itemIds)].filter((id) => cards[id]).slice(0, PRACTICE_MAX_ITEMS);
    if (items.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const patch = reviewPatch(buildReview(get(), cards, items, now), cards, now, false);
    set(patch);
    return patch.reviewLesson;
  },

  async startSectionRefresh(now) {
    const cards = await getRepo().getCards();
    const items = sectionRefreshItems({ ...get(), cards }, now);
    if (items.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const patch = reviewPatch(buildReviewOfFirst(get(), cards, items, now), cards, now, false);
    set(patch);
    return patch.reviewLesson;
  },

  async recordReviewResult({ result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const written = await writeSession(r, {
      target: { kind: 'review' },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps: get().steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
    });
    const outcome = outcomeOf(written, get());
    // One finished review opens the next step (ADR 0009 §2), however many items are still due.
    const next = get().steps[get().path.nextIndex];
    const reviewedStepId = next ? stepIdOf(next) : null;
    if (reviewedStepId !== null) await r.setKv(REVIEW_GATE_KEY, reviewedStepId);
    set({ streak, reviewedStepId });
    await get().refreshDue(now);
    const [todayXp, totalXp, recentXpDays, xpHistory, goalXp] = await Promise.all([
      r.xpOnDay(day),
      r.totalXp(),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
      goalFor(r, get().prefs.dailyGoalMinutes, now),
    ]);
    set({ todayXp, totalXp, recentXpDays, xpHistory, goalXp });
    get().scheduleSync();
    return outcome;
  },
});
