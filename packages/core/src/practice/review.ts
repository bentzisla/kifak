import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import { introducedByLesson, testedItems } from '../engine/answers';
import type { ImportanceOf } from '../srs/importance';
import { PRACTICE_MAX_ITEMS, rankByPriority, type ItemState } from '../srs/practice';

/** Exercises never used in a review: teaching-only cards, and dialogues (too long for a quick review). */
const EXCLUDED_KINDS = new Set<string>(['intro_card', 'grammar_tip', 'tip_card', 'dialogue']);
/** At most this many exercises per item. */
export const REVIEW_EXERCISES_PER_ITEM = 2;
export const REVIEW_MAX_EXERCISES = 15;
/** "Extra practice" (nothing due): how many weakest items to revisit. */
export const EXTRA_PRACTICE_ITEMS = 10;

export type ReviewSeed = Date | string | number;

export interface BuildReviewInput {
  /** Picked item ids, in priority order (most overdue / weakest first). */
  items: readonly ItemId[];
  /** Lessons to draw authored exercises from (the app passes only the ones the learner has played). */
  lessons: readonly Lesson[];
  lexicon: Record<string, LexiconItem>;
  /** Seed for deterministic shuffling; a Date is also used for the id (`review.YYYY-MM-DD`, UTC) unless `day` is given. */
  seedOrNow: ReviewSeed;
  /** Local day for the lesson id (YYYY-MM-DD). */
  day?: string;
  /** Course `enabledExerciseKinds`; when given, only these kinds are used. */
  enabledKinds?: readonly string[];
  /**
   * Items the learner has been taught. When given, an exercise is skipped if any item it tests is not in this set,
   * so a review never tests something never taught. Omitted = no restriction.
   */
  learned?: ReadonlySet<ItemId>;
  /**
   * Course order (`lessonOrder(bundle)`). When given, Arabic shared by several items counts for the ones introduced
   * by the exercise's own lesson, not for a later item with the same text (see `TestedItemsOptions`).
   */
  lessonOrder?: readonly string[];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** mulberry32 */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

interface Candidate {
  key: string;
  exercise: Exercise;
  /** The lesson introduces one of the picked items. */
  home: boolean;
  tested: ItemId[];
}

/**
 * Synthetic review lesson (docs/screens/practice.md, 02-architecture §3): authored exercises only, chosen from
 * `lessons` so that every picked item is tested, <= 2 exercises per item, <= 15 exercises in total.
 * Pure and deterministic for a given input.
 */
export function buildReviewLesson(input: BuildReviewInput): Lesson {
  const { items, lessons, lexicon, seedOrNow, day, enabledKinds, learned, lessonOrder } = input;
  const picked = new Set(items);
  const seedStr = seedOrNow instanceof Date ? seedOrNow.toISOString().slice(0, 10) : String(seedOrNow);
  const dayStr = day ?? (seedOrNow instanceof Date ? seedStr : seedStr.slice(0, 10));
  const rand = rng(hash(`${seedStr}|${items.join(',')}`));
  const enabled = enabledKinds ? new Set(enabledKinds) : undefined;

  const byItem = new Map<ItemId, Candidate[]>();
  const seen = new Set<string>();
  for (const lesson of lessons) {
    const homeItems = new Set(lesson.newItems);
    const introducedBefore = lessonOrder ? introducedByLesson(lexicon, lessonOrder, lesson.id) : undefined;
    lesson.exercises.forEach((exercise, i) => {
      if (EXCLUDED_KINDS.has(exercise.kind) || (enabled && !enabled.has(exercise.kind))) return;
      const tested = testedItems(exercise, lexicon, { introducedBefore });
      if (learned && tested.some((t) => !learned.has(t))) return;
      const hits = tested.filter((t) => picked.has(t));
      if (hits.length === 0) return;
      const key = `${lesson.id}#${i}`;
      if (seen.has(key)) return;
      seen.add(key);
      const cand: Candidate = { key, exercise, home: hits.some((t) => homeItems.has(t)), tested };
      for (const t of hits) (byItem.get(t) ?? byItem.set(t, []).get(t)!).push(cand);
    });
  }
  // Per item: shuffled, then home-lesson exercises first (stable sort keeps the shuffle inside each group).
  for (const [id, cs] of byItem) byItem.set(id, shuffle(cs, rand).sort((a, b) => Number(b.home) - Number(a.home)));

  const chosen: Candidate[] = [];
  const chosenKeys = new Set<string>();
  const count = new Map<ItemId, number>();
  const take = (id: ItemId): boolean => {
    const next = (byItem.get(id) ?? []).find((c) => !chosenKeys.has(c.key));
    if (!next) return false;
    chosen.push(next);
    chosenKeys.add(next.key);
    for (const t of next.tested) if (picked.has(t)) count.set(t, (count.get(t) ?? 0) + 1);
    return true;
  };

  // Round 1: every item not yet covered gets one exercise. Rounds 2+: top up to 2 per item until the cap.
  for (const id of items) {
    if (chosen.length >= REVIEW_MAX_EXERCISES) break;
    if ((count.get(id) ?? 0) < 1) take(id);
  }
  for (let round = 2; round <= REVIEW_EXERCISES_PER_ITEM; round++) {
    for (const id of items) {
      if (chosen.length >= REVIEW_MAX_EXERCISES) break;
      if ((count.get(id) ?? 0) < round) take(id);
    }
  }

  const exercises = shuffle(chosen, rand).map((c) => c.exercise);
  return { id: `review.${dayStr}`, type: 'frame', newItems: [], reviewItems: [...items], exercises };
}

/** True for the synthetic lessons built by `buildReviewLesson`. */
export function isReviewLessonId(id: string): boolean {
  return id.startsWith('review.');
}

export interface ExtraPracticeOptions {
  /** Importance tier of an item (ADR 0008 §2). */
  importanceOf: ImportanceOf;
  /** The time `R(now)` is measured at. */
  now: Date;
}

/**
 * "Extra practice" when nothing is due: the weakest learned items (lowest FSRS stability, then soonest due).
 * With `opts` (ADR 0008 §2) every learned item is ranked by `w x (1 - R(now))` instead, so the everyday words
 * that have faded most come first (ties: earlier due, then itemId).
 */
export function pickExtraPracticeItems(
  states: readonly ItemState[],
  limit: number = EXTRA_PRACTICE_ITEMS,
  opts?: ExtraPracticeOptions,
): ItemState[] {
  const cap = Math.min(limit, PRACTICE_MAX_ITEMS);
  if (opts) return rankByPriority(states, opts.now, opts.importanceOf).slice(0, cap);
  return [...states]
    .sort(
      (a, b) =>
        a.card.stability - b.card.stability ||
        Date.parse(a.card.due) - Date.parse(b.card.due) ||
        a.itemId.localeCompare(b.itemId),
    )
    .slice(0, cap);
}
