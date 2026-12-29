import { lessonOrder, type Lesson } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS, buildReviewLesson, foldRiders, isReviewableItem, isUnlearned, leechItems, metItems, missedItems, partnersOf, testedItemsOfEveryAnswer, type CardJson, type ConfusionPair } from '@app/core';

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

/** At most this many missed words (`missedOf`) join one review. */
export const MISSED_PER_REVIEW = 3;

/**
 * Words added to lessons the learner already played, never taught (`missedItems`), in path order. Empty without
 * `state.introduced` (then nothing tells a missed word from one met elsewhere).
 */
export function missedOf(state: ReviewBuildState, cards: Record<string, CardJson>): string[] {
  const introduced = state.introduced;
  if (!introduced) return [];
  const played = playedLessons(state.steps, state.path, state.lessonProgress);
  return missedItems(played, (id) => Object.hasOwn(cards, id), introduced).filter((id) => Object.hasOwn(lexicon, id) && isReviewableItem(lexicon[id]!));
}

const metCache = new WeakMap<object, { path: unknown; steps: unknown; met: ReadonlySet<string> }>();

/**
 * Items the learner met in a played lesson that did not teach them (core `metItems`), cached per `lessonProgress` object.
 * A missed word found here gets "תזכורת" on its intro card, not "מילה חדשה" (Ben's report on محطّة, 2026-12-09).
 */
export function metOf(state: Pick<AppState, 'steps' | 'path' | 'lessonProgress'>): ReadonlySet<string> {
  const hit = metCache.get(state.lessonProgress);
  if (hit && hit.path === state.path && hit.steps === state.steps) return hit.met;
  const met = metItems(playedLessons(state.steps, state.path, state.lessonProgress), lexicon);
  metCache.set(state.lessonProgress, { path: state.path, steps: state.steps, met });
  return met;
}

/**
 * The review lesson for `items` (ids with a card, most urgent first; or a missed word, `missedOf`, which has none): authored exercises from the lessons the learner
 * has played, a generated one for an item with none (ADR 0008 §3), and a leech's intro card first (ADR 0008 §2).
 */
export function buildReview(
  state: ReviewBuildState,
  cards: Record<string, CardJson>,
  items: readonly string[],
  now: Date,
  maxExercises?: number,
): Lesson {
  // A picked item with no card is a missed word: it is reviewed as learned but not introduced, so it gets its intro card first.
  const missed = items.filter((id) => !Object.hasOwn(cards, id));
  const learned = new Set([...Object.keys(cards), ...missed]);
  // An item with a card whose intro card the learner never saw (its lesson was skipped by a test-out): its intro card comes
  // first when it is picked, the way a leech is re-taught; otherwise nothing tests it; it is never a distractor (ADR 0019 §4).
  const introduced = state.introduced;
  const notIntroduced = new Set([...(introduced ? [...learned].filter((id) => !introduced.has(id)) : []), ...missed]);
  const order = lessonOrder(course);
  const lesson = buildReviewLesson({
    items,
    lessons: playedLessons(state.steps, state.path, state.lessonProgress),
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
    notIntroduced,
    ...(maxExercises !== undefined ? { maxExercises } : {}),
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
  const tested = new Set(wide.exercises.flatMap((e) => testedItemsOfEveryAnswer(e, lexicon)));
  return ranked.filter((id) => tested.has(id));
}

/**
 * `ids` (most urgent first) with every word inside another of them folded into it (`foldRiders`, ADR 0037 §4): the chunk's
 * exercise reviews the word too, so the word takes no place of its own, and the chunk takes the place of its most urgent
 * member. Ids without a card (missed words) are not folded and come first.
 */
export function foldRiderIds(cards: Record<string, CardJson>, ids: readonly string[]): string[] {
  const states = ids.flatMap((itemId) => (Object.hasOwn(cards, itemId) ? [{ itemId, card: cards[itemId]! }] : []));
  return [...ids.filter((id) => !Object.hasOwn(cards, id)), ...foldRiders(states, lexicon).map((s) => s.itemId)];
}

/** `buildReview` for the first `PRACTICE_MAX_ITEMS` of `ranked` that get an exercise (`reviewableOf`). */
export function buildReviewOfFirst(state: ReviewBuildState, cards: Record<string, CardJson>, ranked: readonly string[], now: Date): Lesson {
  return buildReview(state, cards, foldRiderIds(cards, reviewableOf(state, cards, ranked, now)).slice(0, PRACTICE_MAX_ITEMS), now);
}

/**
 * `items` with up to `MISSED_PER_REVIEW` missed words (`missedOf`) that a review can test put first, at most
 * `limit` (`PRACTICE_MAX_ITEMS`, or the review's `practiceSessionSize`) in all (bug hunt 2026-11-29). A review only picks cards, so without this a word added to a lesson
 * the learner had already played was never taught.
 */
export function withMissed(
  state: ReviewBuildState,
  cards: Record<string, CardJson>,
  items: readonly string[],
  now: Date,
  limit: number = PRACTICE_MAX_ITEMS,
): string[] {
  const missed = missedOf(state, cards);
  if (missed.length === 0) return [...items];
  const take = reviewableOf(state, cards, missed, now).slice(0, MISSED_PER_REVIEW);
  return [...take, ...items.filter((id) => !take.includes(id))].slice(0, limit);
}
