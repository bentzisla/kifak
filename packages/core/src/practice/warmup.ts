import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import type { ImportanceOf } from '../srs/importance';
import { pickWarmupItems } from '../srs/neglect';
import { PRACTICE_MAX_ITEMS, type ItemState } from '../srs/practice';
import { buildReviewLesson } from './review';
import { foldRiders } from './riders';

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
  /** The learner cannot speak (`prefs.skipSpeaking`): a generated review of a strong item is typed (`type_ar`), not said (ADR 0017 §7). */
  skipSpeaking?: boolean;
  /**
   * When the learner first completed each lesson (ISO or ms), in any order (ADR 0012 §4): an item never graded since
   * its introduction joins the warm-up once 3 lessons were completed after it. Omitted = due items only.
   */
  lessonCompletedAt?: readonly (string | number)[];
  /** Active confusion pairs (`partnersOf`, ADR 0018 §3): a picked item in one gets its contrast exercise. */
  contrasts?: Readonly<Record<ItemId, readonly ItemId[]>>;
  /** ADR 0019 §4: items never recalled yet (`isUnlearned`): a picked one is shown with its intro card first (not counted in `max`). */
  reintroduce?: ReadonlySet<ItemId>;
  /**
   * ADR 0019 §4: items with a card whose intro card the learner has never seen (`BuildReviewInput.notIntroduced`). The
   * warm-up shows no intro card for them, so it never tests one (not even inside another item's `match_pairs`) and never
   * offers one as a distractor.
   */
  notIntroduced?: ReadonlySet<ItemId>;
}

/**
 * Interleaved warm-up for the start of a lesson (ADR 0008 §3, ADR 0012 §4): up to `max` exercises that review the
 * most neglected due items. The items are the top `max` by `pickWarmupItems` (due, or never graded since their intro
 * and `WARMUP_UNTESTED_AFTER_LESSONS` lessons old; never a mastered one; ranked by the flattened tier weight x
 * `(1 - R(now))` x the neglect factor; a word inside a picked chunk rides in it, `foldRiders`, ADR 0037 §4); the exercises come from `buildReviewLesson` with one exercise per item,
 * authored ones from the played `lessons` first and a generated single-item exercise (`generateItemExercise`) when an
 * item has none. No intro cards, no leech re-teaching. An exercise that tests several picked items covers them all, so
 * there can be fewer exercises than items. Returns `[]` when nothing is eligible. Pure and deterministic for a given input.
 *
 * Pass the result as `createSession(..., { warmup })`. The app passes NO warm-up for the first lesson of the course
 * (the learner has nothing to review yet; nothing here knows which lesson is first, the caller decides).
 */
export function pickWarmup(input: PickWarmupInput): Exercise[] {
  const { states, now, importanceOf, lessons, lexicon, learned, lessonOrder, seed, enabledKinds, lessonCompletedAt, skipSpeaking, contrasts, reintroduce, notIntroduced } = input;
  const max = Math.min(Math.floor(input.max ?? WARMUP_MAX_EXERCISES), PRACTICE_MAX_ITEMS);
  if (!(max > 0)) return [];
  // A never-introduced item is not warmed up (its first review shows its intro card, ADR 0019 §4).
  const eligible = notIntroduced && notIntroduced.size > 0 ? states.filter((s) => !notIntroduced.has(s.itemId)) : states;
  // ADR 0037 §4: a word inside a chunk that is also picked rides in the chunk's exercise and takes no place of its own.
  const picked = foldRiders(pickWarmupItems(eligible, now, PRACTICE_MAX_ITEMS, { importanceOf, lessonCompletedAt }), lexicon).slice(0, max);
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
    generate: { learned, stabilityOf: (id) => stability.get(id), lessonOrder, ...(skipSpeaking ? { skipSpeaking } : {}) },
    exercisesPerItem: 1,
    ...(contrasts ? { contrasts } : {}),
    ...(notIntroduced && notIntroduced.size > 0 ? { notIntroduced } : {}),
    ...(reintroduce && reintroduce.size > 0 ? { leeches: new Set(picked.map((s) => s.itemId).filter((id) => reintroduce.has(id))) } : {}),
  });
  // Intro cards stay only for an item being re-introduced (ADR 0019 §4); they do not count toward `max`.
  const out: Exercise[] = [];
  let real = 0;
  for (const e of review.exercises) {
    if (e.kind === 'intro_card') {
      if (reintroduce?.has(e.item)) out.push(e);
      continue;
    }
    if (real >= max) break;
    out.push(e);
    real++;
  }
  // An intro card left at the end (its exercise fell past `max`) is dropped.
  while (out.length > 0 && out[out.length - 1]!.kind === 'intro_card') out.pop();
  return out;
}
