import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import type { ImportanceOf } from '../srs/importance';
import { PRACTICE_MAX_ITEMS, pickPracticeItems, type ItemState } from '../srs/practice';
import { buildReviewLesson } from './review';

/** Interleaving (ADR 0008 §3): a lesson opens with at most this many due review exercises. */
export const WARMUP_MAX_EXERCISES = 3;

export interface PickWarmupInput {
  /** FSRS state of every item that has a card. */
  states: readonly ItemState[];
  now: Date;
  importanceOf: ImportanceOf;
  /** The lessons the learner has played: the authored exercises are drawn from these only. */
  lessons: readonly Lesson[];
  lexicon: Record<string, LexiconItem>;
  /** Items the learner has been taught: an exercise testing anything else is never used, and generated distractors come from here. */
  learned: ReadonlySet<ItemId>;
  /** Course order (`lessonOrder(bundle)`). */
  lessonOrder: readonly string[];
  /** Deterministic shuffling / generation seed (the app passes e.g. the lesson id plus the local day). */
  seed: string;
  /** How many due items (and so exercises, at most) to warm up with. Default `WARMUP_MAX_EXERCISES` (3); never above 15. */
  max?: number;
  /** Course `enabledExerciseKinds`; when given, only these kinds are used. */
  enabledKinds?: readonly string[];
}

/**
 * Interleaved warm-up for the start of a lesson (ADR 0008 §3): up to `max` exercises that review the most urgent due
 * items. The items are the top `max` due ones by priority (`w x (1 - R(now))`, `pickPracticeItems`); the exercises come
 * from `buildReviewLesson` with one exercise per item, authored ones from the played `lessons` first and a generated
 * single-item exercise (`generateItemExercise`) when an item has none. No intro cards, no leech re-teaching. An exercise
 * that tests several picked items covers them all, so there can be fewer exercises than items. Returns `[]` when nothing
 * is due. Pure and deterministic for a given input.
 *
 * Pass the result as `createSession(..., { warmup })`. The app passes NO warm-up for the first lesson of the course
 * (the learner has nothing to review yet; nothing here knows which lesson is first, the caller decides).
 */
export function pickWarmup(input: PickWarmupInput): Exercise[] {
  const { states, now, importanceOf, lessons, lexicon, learned, lessonOrder, seed, enabledKinds } = input;
  const max = Math.min(Math.floor(input.max ?? WARMUP_MAX_EXERCISES), PRACTICE_MAX_ITEMS);
  if (!(max > 0)) return [];
  const picked = pickPracticeItems(states, now, max, { importanceOf });
  if (picked.length === 0) return [];
  const stability = new Map(picked.map((s) => [s.itemId, s.card.stability]));
  const review = buildReviewLesson({
    items: picked.map((s) => s.itemId),
    lessons,
    lexicon,
    seedOrNow: seed,
    enabledKinds,
    learned,
    lessonOrder,
    generate: { learned, stabilityOf: (id) => stability.get(id), lessonOrder },
    exercisesPerItem: 1,
  });
  return review.exercises.filter((e) => e.kind !== 'intro_card').slice(0, max);
}
