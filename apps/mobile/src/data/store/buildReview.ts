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
};

/**
 * The review lesson for `items` (ids with a card, most urgent first): authored exercises from the lessons the learner
 * has played, a generated one for an item with none (ADR 0008 §3), and a leech's intro card first (ADR 0008 §2).
 */
export function buildReview(state: ReviewBuildState, cards: Record<string, CardJson>, items: readonly string[], now: Date): Lesson {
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
    // ADR 0017 §7: a strong item is asked aloud (`say_he_to_ar`) unless the mic is off.
    generate: { learned, stabilityOf: (id) => cards[id]?.stability, lessonOrder: order, skipSpeaking: state.prefs?.micOn === false },
    // Leeches are re-taught (ADR 0008 §2), and so is an item never recalled yet (ADR 0019 §4): intro card first.
    leeches: new Set([...leechItems(statesOf(cards)).map((s) => s.itemId), ...statesOf(cards).filter((s) => isUnlearned(s.card)).map((s) => s.itemId)]),
    ...(state.confusionPairs && state.confusionPairs.length > 0 ? { contrasts: partnersOf(state.confusionPairs) } : {}),
  });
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
