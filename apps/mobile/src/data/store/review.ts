import type { Lesson } from '@app/content-schema';
import {
  EXTRA_PRACTICE_ITEMS,
  reviewXpV2,
  PRACTICE_MAX_ITEMS,
  practiceSessionSize,
  foldRiders,
  isDue,
  pickExtraPracticeItems,
  rankByPriority,
  recordActivity,
  type CardJson,
  type SessionSummary,
  type StepId,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { lexicon } from '../content';
import { importanceOfId } from '../importance';
import { newId } from '../ids';
import { writeSession } from '../persist';
import { noteUsage } from '../usage';
import { buildReview, foldRiderIds, reviewableOf, withMissed } from './buildReview';
import { afterSaved, getRepo, goalFor, loadRecentXpDays, loadXpHistory, reviewStatesOf, snapshotOf, today } from './helpers';
import { outcomeOf, type SessionOutcome } from './outcome';
import { sectionRefreshState } from './refresh';
import { reviewStepState } from './reviewStep';
import type { AppState } from './types';

/**
 * What a finished review records (the `/review` route): the summary with the review's XP. Its `newItemsLearned` stays: they
 * are the words this review introduced (a missed word, `withMissed`, or a card a test-out skipped past), so the save creates
 * their cards (`allowNew`) and records them as introduced. Cleared, as it was until 1.10.94, their grades were dropped and
 * the word stayed "missed", so every review opened with the same intro card and exercise (Ben's report on بنك, 2026-12-10).
 */
export function reviewResultOf(summary: SessionSummary): SessionSummary {
  return { ...summary, xp: reviewXpV2({ itemsReviewed: new Set(summary.itemGrades.map((g) => g.itemId)).size, accuracy: summary.accuracy }) };
}

export type RecordReviewInput = {
  lessonId: string;
  result: SessionSummary;
  now: Date;
};

/**
 * Where the review in progress was started from, so the Lesson Complete screen can return there, and what finishing
 * it records: a Practice-tab review goes back to Practice; a targeted review (after a failed checkpoint) and the
 * section refresh go back to Learn, and the refresh also records the step that ends its section (ADR 0009 §3).
 */
export type ReviewOrigin =
  | { kind: 'practice' }
  | { kind: 'learn' }
  | { kind: 'sectionRefresh'; sectionId: number; stepId: StepId }
  /** A review step inside a unit (ADR 0019 §2), recorded against the lesson it follows. */
  | { kind: 'reviewStep'; unitId: string; stepId: StepId };

/** The practice review: building the session and recording its result. */
export type ReviewSlice = {
  /** The synthetic lesson of the review in progress (set by `startReview` and `startTargetedReview`). */
  reviewLesson?: Lesson;
  /** True when the current review is "extra practice" (nothing was due). */
  reviewIsExtra: boolean;
  /** Where `reviewLesson` was started from; set with it. */
  reviewOrigin: ReviewOrigin;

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
   * The section refresh (ADR 0009 §3): while `sectionRefreshState` says the gate is closed, a review of the unused items
   * it lists, the most important first, at most 15 a session. Sets `reviewLesson` like `startReview` with
   * `reviewOrigin: sectionRefresh`; returns undefined (and clears `reviewLesson`) when the gate is open or no exercise
   * exists. Built from the store's own cards, so it agrees with what the Learn screen shows.
   */
  startSectionRefresh(now: Date): Promise<Lesson | undefined>;
  /**
   * A review step inside a unit (ADR 0019 §2): while `reviewStepState` says one stands, a review of the due items it lists,
   * at most 15. Sets `reviewLesson` with `reviewOrigin: reviewStep`; returns undefined (and clears `reviewLesson`) when no
   * step stands or no exercise exists.
   */
  startReviewStep(now: Date): Promise<Lesson | undefined>;
  /**
   * FSRS grades (each card scheduled for its importance tier) + review XP v2 (`clamp(round(items graded x accuracy), 2, 20)`)
   * + streak day. Never advances the path. A section refresh (`reviewOrigin`) is recorded against the step that ends
   * its section, which opens the next section (`sectionRefreshes`). Returns what the learner earned (`newCards` is always 0).
   */
  recordReviewResult(input: RecordReviewInput): Promise<SessionOutcome>;
};

/**
 * The store update that makes `lesson` the review in progress, with the numbers that come from `cards`; an empty lesson
 * clears the review instead, so a failed build can never replay a stale one.
 */
function reviewPatch(lesson: Lesson, cards: Record<string, CardJson>, now: Date, extra: boolean, origin: ReviewOrigin): Partial<AppState> {
  if (lesson.exercises.length === 0) return { reviewLesson: undefined };
  const { dueCount, reviewPressure, learnedCount, cardStability } = snapshotOf(cards, now);
  return { reviewLesson: lesson, reviewIsExtra: extra, reviewOrigin: origin, dueCount, reviewPressure, learnedCount, cardStability, cards };
}

export const createReviewSlice: StateCreator<AppState, [], [], ReviewSlice> = (set, get) => ({
  reviewLesson: undefined,
  reviewIsExtra: false,
  reviewOrigin: { kind: 'practice' },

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
    // ADR 0037 §3: a heavy queue gets a longer review (25 items over 100 due), counted as the due count is: a word inside a
    // due chunk rides in it (§4, `foldRiders`) and takes no place of its own.
    const size = practiceSessionSize(foldRiders(due, lexicon).length);
    // A few words added to lessons already played come first (`withMissed`), with their intro card.
    const lesson = extra
      ? buildReview(get(), cards, withMissed(get(), cards, pickExtraPracticeItems(states, EXTRA_PRACTICE_ITEMS, { importanceOf: importanceOfId, now }).map((p) => p.itemId), now), now)
      : buildReview(get(), cards, withMissed(get(), cards, foldRiderIds(cards, reviewableOf(get(), cards, due.map((p) => p.itemId), now)).slice(0, size), now, size), now, size);
    const patch = reviewPatch(lesson, cards, now, extra, { kind: 'practice' });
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
    const patch = reviewPatch(buildReview(get(), cards, items, now), cards, now, false, { kind: 'learn' });
    set(patch);
    return patch.reviewLesson;
  },

  async startSectionRefresh(now) {
    const state = get();
    const { gate, items } = sectionRefreshState(state, now);
    if (gate.kind !== 'refresh') {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const origin: ReviewOrigin = { kind: 'sectionRefresh', sectionId: gate.sectionId, stepId: gate.stepId };
    const patch = reviewPatch(buildReview(state, state.cards, items.slice(0, PRACTICE_MAX_ITEMS), now), state.cards, now, false, origin);
    set(patch);
    return patch.reviewLesson;
  },

  async startReviewStep(now) {
    const state = get();
    const { gate, items } = reviewStepState(state, now);
    if (gate.kind !== 'review') {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const origin: ReviewOrigin = { kind: 'reviewStep', unitId: gate.unitId, stepId: gate.stepId };
    const picked = withMissed(state, state.cards, items.slice(0, PRACTICE_MAX_ITEMS), now);
    const patch = reviewPatch(buildReview(state, state.cards, picked, now), state.cards, now, false, origin);
    set(patch);
    return patch.reviewLesson;
  },

  async recordReviewResult({ result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const origin = get().reviewOrigin;
    // A section refresh and a review step are both recorded against a step (ADR 0009 §3, ADR 0019 §2).
    const refreshOf = origin.kind === 'sectionRefresh' || origin.kind === 'reviewStep' ? origin.stepId : undefined;
    const written = await writeSession(r, {
      target: { kind: 'review', ...(refreshOf ? { sectionRefreshOf: refreshOf } : {}) },
      result,
      now,
      dayOf: today,
      day,
      eventId: newId(),
      streak,
      steps: get().steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
    });
    // Saved: from here on nothing rejects (see `afterSaved`).
    const outcome = outcomeOf(written, get());
    set((s) => ({
      streak,
      // The refresh is finished: the gate of its section opens (the event log says the same after a restart or a sync).
      ...(refreshOf ? { sectionRefreshes: { ...s.sectionRefreshes, [refreshOf]: s.sectionRefreshes[refreshOf] ?? written.event.createdAt } } : {}),
    }));
    await afterSaved('review', async () => {
      await get().refreshDue(now);
      const [todayXp, totalXp, recentXpDays, xpHistory, goalXp] = await Promise.all([
        r.xpOnDay(day),
        r.totalXp(),
        loadRecentXpDays(r, now),
        loadXpHistory(r, now),
        goalFor(r, get().prefs.dailyGoalMinutes, now),
      ]);
      set({ todayXp, totalXp, recentXpDays, xpHistory, goalXp });
    });
    // ADR 0029 §2: the day's review count, in the anonymous usage log (a no-op unless the build sends and the switch is on).
    await noteUsage(r, day, { type: 'review' }, get().todayXp >= get().goalXp);
    get().scheduleSync();
    return outcome;
  },
});
