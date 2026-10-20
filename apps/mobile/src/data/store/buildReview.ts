import { lessonOrder, type Lesson } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS, buildReviewLesson, isUnlearned, leechItems, partnersOf, testedItems, type CardJson, type ConfusionPair } from '@app/core';

import { course, lexicon } from '../content';
import { playedLessons, statesOf, today } from './helpers';
import type { AppState } from './types';

/** What a review build reads from the store: the path, the position on it and the lessons played. */
export type ReviewBuildState = Pick<AppState, 'steps' | 'path' | 'lessonProgress'> & {
  prefs?: Pick<AppState['prefs'], 'micOn'>;
  /** Active confusion pairs (ADR 0018 §3): a picked item in one opens with its contrast exercise. */
  confusionPairs?: readonly ConfusionPair[];
  /** Items whose intro card the learner has seen (`deriveIntroduced`). Absent = every card counts as introduced. */
  introduced?: ReadonlySet<string>;
};

/**
 * The review lesson for `items` (ids with a card, most urgent first): authored exercises from the lessons the learner
 * has played, a generated one for an item with none (ADR 0008 §3), and a leech's intro card first (ADR 0008 §2).
 */
export function buildReview(state: ReviewBuildState, cards: Record<string, CardJson>, items: readonly string[], now: Date): Lesson {
  const learned = new Set(Object.keys(cards));
  // An item with a card whose intro card the learner never saw (its lesson was skipped by a test-out): its intro card comes
  // first, the way a leech is re-taught, and it is never a distractor (ADR 0019 §4).
  const introduced = state.introduced;
  const notIntroduced = new Set(introduced ? [...learned].filter((id) => !introduced.has(id)) : []);
  const taught = notIntroduced.size > 0 ? new Set([...learned].filter((id) => !notIntroduced.has(id))) : learned;
  const order = lessonOrder(course);
  const lesson = buildReviewLesson({
    items,
    lessons: playedLessons(state.steps, state.path.nextIndex, state.lessonProgress),
    learned,
    lexicon,
    lessonOrder: order,
    seedOrNow: now,
    day: today(now),
    enabledKinds: course.course.enabledExerciseKinds,
    // ADR 0017 §7: a strong item is asked aloud (`say_he_to_ar`) unless the mic is off.
    generate: { learned: taught, stabilityOf: (id) => cards[id]?.stability, lessonOrder: order, skipSpeaking: state.prefs?.micOn === false },
    // Leeches are re-taught (ADR 0008 §2), and so is an item never recalled yet (ADR 0019 §4): intro card first.
    leeches: new Set([...leechItems(statesOf(cards)).map((s) => s.itemId), ...statesOf(cards).filter((s) => isUnlearned(s.card)).map((s) => s.itemId), ...notIntroduced]),
    ...(state.confusionPairs && state.confusionPairs.length > 0 ? { contrasts: partnersOf(state.confusionPairs) } : {}),
  });
  // The items this review introduces (their intro card is in it): recorded as the session's new items, so they count as introduced.
  const introducing = lesson.exercises.flatMap((e) => (e.kind === 'intro_card' && notIntroduced.has(e.item) ? [e.item] : []));
  return introducing.length > 0 ? { ...lesson, newItems: [...new Set(introducing)] } : lesson;
}

/**
 * The ids of `ranked` (in that order) that a review built from all of them can test. An item no exercise can test is
 * left out, so it never takes the place of one that can be reviewed (and a review is never built around it).
 */
export function reviewableOf(state: ReviewBuildState, cards: Record<string, CardJson>, ranked: readonly string[], now: Date): string[] {
  if (ranked.length === 0) return [];
  const wide = buildReview(state, cards, ranked, now);
  const tested = new Set(wide.exercises.flatMap((e) => testedItems(e, lexicon)));
  return ranked.filter((id) => tested.has(id));
}

/** `buildReview` for the first `PRACTICE_MAX_ITEMS` of `ranked` that get an exercise (`reviewableOf`). */
export function buildReviewOfFirst(state: ReviewBuildState, cards: Record<string, CardJson>, ranked: readonly string[], now: Date): Lesson {
  return buildReview(state, cards, reviewableOf(state, cards, ranked, now).slice(0, PRACTICE_MAX_ITEMS), now);
}
