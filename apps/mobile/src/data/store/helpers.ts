import type { Lesson } from '@app/content-schema';
import {
  ADAPTIVE_GOAL_DAYS,
  XP_HISTORY_DAYS,
  adaptiveGoalXp,
  addLocalDays,
  daysEndingOn,
  dueToReview,
  PACE_LOOKBACK_DAYS,
  reviewPressure as coreReviewPressure,
  toLocalDay,
  type CardJson,
  type ItemState,
  type PathState,
  type PathStep,
} from '@app/core';
import { getCalendars } from 'expo-localization';

import { course, lexicon } from '../content';
import { importanceOfId } from '../importance';
import { reviewStatesOf } from '../reviewable';
import { type LessonProgress, type ProgressRepo, type UserPrefs } from '../repo';
import { getRepo } from '../stores';

export { getRepo, reviewStatesOf };

const FALLBACK_TIME_ZONE = 'Asia/Jerusalem';

/**
 * The part of a record action that runs after the session was saved (re-reading the numbers the screens show). It
 * never fails the action: the session IS saved, and the record actions reject only when nothing of it was (so Lesson
 * Complete's "try again" can never record it twice, audit PLY-10). The numbers catch up at the next read.
 */
export async function afterSaved(what: string, refresh: () => Promise<void>): Promise<void> {
  try {
    await refresh();
  } catch (e) {
    console.warn(`[${what}] saved, but the numbers could not be re-read`, e instanceof Error ? e.message : String(e));
  }
}

/** Device time zone (IANA), falling back to Asia/Jerusalem. */
export function deviceTimeZone(): string {
  try {
    return getCalendars()[0]?.timeZone ?? FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** Every lesson of the course as it reads now: `course` is rebuilt when the learner's gender changes, so never cache this. */
export const allLessons = (): Lesson[] => course.units.flatMap((u) => [...u.lessonsData, ...(u.extrasData ?? [])]);

export const today = (now: Date): string => toLocalDay(now, deviceTimeZone());

/** Local days before today, oldest → newest, length `count`. Calendar arithmetic, so a 23 h or 25 h DST day is not skipped. */
export function daysBefore(now: Date, count: number): string[] {
  return daysEndingOn(addLocalDays(today(now), -1), count);
}

/** Sparse XP totals for the profile graph window (idle days are filled with 0 in core). */
export async function loadXpHistory(r: ProgressRepo, now: Date): Promise<Record<string, number>> {
  return r.xpByDay(addLocalDays(today(now), -(XP_HISTORY_DAYS - 1)));
}

/** Today's goal in XP: the chosen minutes, adapted to the XP of the last days (see `adaptiveGoalXp`). */
export async function goalFor(r: ProgressRepo, minutes: UserPrefs['dailyGoalMinutes'], now: Date): Promise<number> {
  const days = daysBefore(now, ADAPTIVE_GOAL_DAYS);
  const byDay = await r.xpByDay(days[0]!);
  return adaptiveGoalXp(minutes, days.map((d) => byDay[d] ?? 0));
}

/** XP per day for the pace lookback window (oldest → newest). */
export async function loadRecentXpDays(r: ProgressRepo, now: Date): Promise<number[]> {
  const days = daysBefore(now, PACE_LOOKBACK_DAYS);
  const byDay = await r.xpByDay(days[0]!);
  return days.map((d) => byDay[d] ?? 0);
}

/** What the store derives from the learner's FSRS cards at one moment (one read of the cards, so the numbers agree). */
export type CardSnapshot = {
  /** Every card by item id. Internal: `sessionOptionsFor` picks the warm-up from it; screens should not select it. */
  cards: Record<string, CardJson>;
  /** Cards due at `now`, of the items a review can test (`reviewStatesOf`); a word inside a due chunk counts once, in it (`dueToReview`, ADR 0037 §4). */
  dueCount: number;
  /** Importance-weighted due count (`reviewPressure`, ADR 0008 §2). */
  reviewPressure: number;
  /** Items with a card, i.e. learned. */
  learnedCount: number;
  /** FSRS stability in days per learned item (the transliteration fades from 21 days, `shouldHideTranslit`). */
  cardStability: Record<string, number>;
};

/** The `ItemState`s of a card map, the shape core's picking functions take. */
export function statesOf(cards: Record<string, CardJson>): ItemState[] {
  return Object.entries(cards).map(([itemId, card]) => ({ itemId, card }));
}

export function snapshotOf(cards: Record<string, CardJson>, now: Date): CardSnapshot {
  const states = statesOf(cards);
  const due = dueToReview(reviewStatesOf(cards), now, lexicon);
  return {
    cards,
    dueCount: due.length,
    reviewPressure: coreReviewPressure(due, now, importanceOfId),
    learnedCount: states.length,
    cardStability: Object.fromEntries(states.map((s) => [s.itemId, s.card.stability])),
  };
}

export async function loadCardSnapshot(r: ProgressRepo, now: Date): Promise<CardSnapshot> {
  return snapshotOf(await r.getCards(), now);
}

/**
 * Lessons the learner has played: path lessons before the current step, plus replays (any lesson with progress). A
 * catch-up lesson behind the frontier (`path.newBefore`, ADR 0023) counts only once played: until then its items were
 * never introduced, so no review may draw on it.
 */
export function playedLessons(steps: readonly PathStep[], path: PathState, progress: Record<string, LessonProgress>): Lesson[] {
  const ids = new Set(Object.keys(progress));
  const notPlayed = new Set(path.newBefore ?? []);
  steps.forEach((step, i) => {
    if (i < path.nextIndex && step.kind === 'lesson' && !notPlayed.has(i)) ids.add(step.lessonId);
  });
  return allLessons().filter((l) => ids.has(l.id));
}
