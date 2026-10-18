import type { Exercise, ItemId, Lesson } from '@app/content-schema';
import type { RemedySlot } from '../engine/session';
import type { StepId } from '../sync/types';
import { timeOf } from '../sync/order';
import { PAIR_WINDOW_DAYS, type ConfusionPair, type MistakeRecord } from './pairs';

/*
 * Remedy cards (ADR 0018 §4-§5): a `tip_card` or `grammar_tip` that declares what it explains (`remedyFor`) opens the
 * learner's next lesson when its trigger fires; a card the learner marked "לא הבנתי" opens it once. One per lesson,
 * ungraded, skippable like any card. Pure: the app passes the derived signals and the device-local history.
 */

/** A linked card is shown automatically at most this many times ... */
export const REMEDY_MAX_SHOWS = 2;
/** ... at least this many days apart. */
export const REMEDY_MIN_GAP_DAYS = 7;
/** Mistakes of a listed type in the current section that make a card due. */
export const REMEDY_SECTION_MISTAKES = 3;

const DAY_MS = 86_400_000;

type CardExercise = Extract<Exercise, { kind: 'tip_card' | 'grammar_tip' }>;
export type RemedyFor = NonNullable<CardExercise['remedyFor']>;

/** A card that can open a lesson. */
export interface RemedyCard {
  /** `remedyCardKey(lessonId, index)`, or `explainCardKey` for an `explainHe` note asked again. */
  key: string;
  lessonId: string;
  /** Index of the exercise in `lesson.exercises`. */
  index: number;
  exercise: Exercise;
}

export const remedyCardKey = (lessonId: string, index: number): string => `${lessonId}#${index}`;
export const explainCardKey = (lessonId: string, index: number): string => `${lessonId}#${index}#explain`;

const isCard = (e: Exercise): e is CardExercise => e.kind === 'tip_card' || e.kind === 'grammar_tip';

/** The cards of `lessons` that declare `remedyFor`, in the order given (pass the lessons in course order). */
export function remedyCardsOf(lessons: readonly Lesson[]): RemedyCard[] {
  return lessons.flatMap((lesson) =>
    lesson.exercises.flatMap((exercise, index) =>
      isCard(exercise) && exercise.remedyFor ? [{ key: remedyCardKey(lesson.id, index), lessonId: lesson.id, index, exercise }] : [],
    ),
  );
}

/** The card at `lesson.exercises[index]` when it is a `tip_card` / `grammar_tip` (with or without `remedyFor`). */
export function cardAt(lesson: Lesson, index: number): RemedyCard | undefined {
  const exercise = lesson.exercises[index];
  return exercise && isCard(exercise) ? { key: remedyCardKey(lesson.id, index), lessonId: lesson.id, index, exercise } : undefined;
}

/** Title of the card made from an `explainHe` note the learner asked to see again. */
export const EXPLAIN_AGAIN_TITLE_HE = 'הסבר שביקשת לראות שוב';

/** The `explainHe` note of `lesson.exercises[index]` as a card of its own, or `undefined` when the exercise has none. */
export function explainCardAt(lesson: Lesson, index: number): RemedyCard | undefined {
  const explainHe = lesson.exercises[index]?.explainHe;
  if (!explainHe || explainHe.trim() === '') return undefined;
  return { key: explainCardKey(lesson.id, index), lessonId: lesson.id, index, exercise: { kind: 'tip_card', titleHe: EXPLAIN_AGAIN_TITLE_HE, bodyHe: explainHe } };
}

/** One time a card opened a lesson (device-local history). `requested`: it was shown because of "לא הבנתי". */
export interface RemedyShow {
  key: string;
  at: string;
  requested?: boolean;
}

export interface PickRemedyInput {
  /** Linked cards (`remedyCardsOf`) of the lessons the learner has played, in course order. */
  cards: readonly RemedyCard[];
  /** Cards the learner marked "לא הבנתי" and has not been shown again yet, oldest first. */
  requested?: readonly RemedyCard[];
  /** Items whose card is a leech (`isLeech`). */
  leeches: ReadonlySet<ItemId>;
  /** Active confusion pairs (`deriveConfusionPairs`). */
  pairs: readonly ConfusionPair[];
  /** Classified mistakes (`deriveMistakes`). */
  mistakes: readonly MistakeRecord[];
  /** The steps of the section the learner is in: mistakes made in their sessions count for `remedyFor.mistakes`. */
  sectionSteps: ReadonlySet<StepId>;
  /** Device-local history of shown remedy cards. */
  shown: readonly RemedyShow[];
  now: Date;
  /** The lesson about to start: a card of its own is never picked (the learner is about to see it anyway). */
  lessonId?: string;
}

export interface PickedRemedy {
  card: RemedyCard;
  /** `requested`: "לא הבנתי"; `items`: a listed item is a leech or in an active pair; `mistakes`: 3 of a listed type in the section. */
  reason: 'requested' | 'items' | 'mistakes';
  /** How many mistakes the trigger has (ranks cards); 0 for `requested`. */
  score: number;
}

/**
 * The card to open the next lesson with, or `undefined` (ADR 0018 §4-§5):
 * 1. the oldest "לא הבנתי" request (once; the app forgets the request when it is shown);
 * 2. else a linked card whose trigger fires and that was shown automatically fewer than `REMEDY_MAX_SHOWS` times, the
 *    last time at least `REMEDY_MIN_GAP_DAYS` days ago. Triggers: an item of `remedyFor.items` is a leech or in an active
 *    pair (score: the mistakes on those items in the last 30 days, at least 1), or `REMEDY_SECTION_MISTAKES` mistakes of a
 *    `remedyFor.mistakes` type in the current section (score: their number). Highest score first, then course order.
 */
export function pickRemedy(input: PickRemedyInput): PickedRemedy | undefined {
  const { now, lessonId } = input;
  const request = (input.requested ?? []).find((c) => c.lessonId !== lessonId);
  if (request) return { card: request, reason: 'requested', score: 0 };

  const paired = new Set(input.pairs.flatMap((p) => [p.a, p.b]));
  const since = now.getTime() - PAIR_WINDOW_DAYS * DAY_MS;
  const recentByItem = new Map<ItemId, number>();
  for (const m of input.mistakes) {
    if (timeOf(m.at) < since || timeOf(m.at) > now.getTime()) continue;
    recentByItem.set(m.itemId, (recentByItem.get(m.itemId) ?? 0) + 1);
  }
  const sectionByType = new Map<string, number>();
  for (const m of input.mistakes) {
    if (m.stepId === undefined || !input.sectionSteps.has(m.stepId)) continue;
    sectionByType.set(m.type, (sectionByType.get(m.type) ?? 0) + 1);
  }

  let best: PickedRemedy | undefined;
  for (const card of input.cards) {
    if (card.lessonId === lessonId || !isCard(card.exercise) || !card.exercise.remedyFor) continue;
    const autoShows = input.shown.filter((s) => s.key === card.key && !s.requested);
    if (autoShows.length >= REMEDY_MAX_SHOWS) continue;
    const lastShown = Math.max(Number.NEGATIVE_INFINITY, ...autoShows.map((s) => timeOf(s.at)));
    if (now.getTime() - lastShown < REMEDY_MIN_GAP_DAYS * DAY_MS) continue;
    const { items = [], mistakes = [] } = card.exercise.remedyFor;
    const hit = items.filter((id) => input.leeches.has(id) || paired.has(id));
    const itemScore = hit.length > 0 ? Math.max(1, hit.reduce((n, id) => n + (recentByItem.get(id) ?? 0), 0)) : 0;
    const typeScore = mistakes.reduce((n, t) => n + (sectionByType.get(t) ?? 0), 0);
    const typeFires = typeScore >= REMEDY_SECTION_MISTAKES;
    if (itemScore === 0 && !typeFires) continue;
    const pick: PickedRemedy =
      typeFires && typeScore >= itemScore ? { card, reason: 'mistakes', score: typeScore } : { card, reason: 'items', score: itemScore };
    // Strictly greater: on a tie the earlier card in course order stays.
    if (!best || pick.score > best.score) best = pick;
  }
  return best;
}

/** The `createSession` opts `remedy` for a picked card. */
export function remedySlotOf(picked: PickedRemedy): RemedySlot {
  return { exercise: picked.card.exercise, key: picked.card.key, lessonId: picked.card.lessonId };
}
