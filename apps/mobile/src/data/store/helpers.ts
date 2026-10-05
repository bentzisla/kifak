import type { Lesson } from '@app/content-schema';
import {
  ADAPTIVE_GOAL_DAYS,
  XP_HISTORY_DAYS,
  adaptiveGoalXp,
  addLocalDays,
  daysEndingOn,
  newCard,
  PACE_LOOKBACK_DAYS,
  review,
  toLocalDay,
  type CardJson,
  type PathStep,
  type SessionSummary,
} from '@app/core';
import { getCalendars } from 'expo-localization';

import { course } from '../content';
import { createRepo, type LessonProgress, type ProgressRepo, type UserPrefs } from '../repo';

const FALLBACK_TIME_ZONE = 'Asia/Jerusalem';

/** Device time zone (IANA), falling back to Asia/Jerusalem. */
export function deviceTimeZone(): string {
  try {
    return getCalendars()[0]?.timeZone ?? FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

/** Every lesson of the course as it reads now: `course` is rebuilt when the learner's gender changes, so never cache this. */
export const allLessons = (): Lesson[] => course.units.flatMap((u) => u.lessonsData);

let repo: ProgressRepo | null = null;
export function getRepo(): ProgressRepo {
  return (repo ??= createRepo());
}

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

/** Lessons the learner has played: path lessons before the current step, plus replays (any lesson with progress). */
export function playedLessons(steps: readonly PathStep[], nextIndex: number, progress: Record<string, LessonProgress>): Lesson[] {
  const ids = new Set(Object.keys(progress));
  steps.forEach((step, i) => {
    if (i < nextIndex && step.kind === 'lesson') ids.add(step.lessonId);
  });
  return allLessons().filter((l) => ids.has(l.id));
}

/**
 * Applies the session's FSRS grades. `existingOnly` (reviews) skips items that have no card yet, so a review never
 * starts tracking something the learner was not taught; lessons and checkpoints create cards as they go.
 */
export async function gradeItems(
  r: ProgressRepo,
  result: SessionSummary,
  now: Date,
  { existingOnly = false }: { existingOnly?: boolean } = {},
): Promise<void> {
  if (result.itemGrades.length === 0) return;
  const cards = await r.getCards([...new Set(result.itemGrades.map((g) => g.itemId))]);
  const grades = existingOnly ? result.itemGrades.filter(({ itemId }) => cards[itemId]) : result.itemGrades;
  const updates = grades.map(({ itemId, grade }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return { itemId, card: review(base, grade, now) };
  });
  if (updates.length > 0) await r.upsertCards(updates);
}
