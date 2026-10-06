/*
 * The one-time `baseline` event for installs that predate the event log (ADR 0007 §3, plan WP A-03b): a snapshot
 * of what the legacy tables hold, so no learner's progress exists only outside the log. PURE: rows in, event
 * fields out; `persist.ts` reads the tables and writes the event.
 *
 * Whatever the server would reject is dropped here and reported in `dropped`, because ONE bad value (a malformed
 * card, an impossible day) would otherwise make the whole baseline unsyncable and strand every other value in it.
 * The learner's local tables are not touched, so nothing is lost on this device.
 */
import { stepIdOf, type BaselineEvent, type CardJson, type PathStep, type StreakState } from '@app/core';
import { CardJson as CardJsonSchema, LocalDay as LocalDaySchema } from '@app/sync-protocol';

import { canonicalIso, clamp01 } from './normalize';
import type { LessonProgress } from './types';

/** What the legacy tables hold. */
export type LegacySnapshot = {
  /** `item_state`: every FSRS card by item id. */
  cards: Readonly<Record<string, CardJson>>;
  /** `xp_log` summed per local day. */
  xpByDay: Readonly<Record<string, number>>;
  /** `lesson_progress`. */
  lessonProgress: readonly LessonProgress[];
  /** `streak`. */
  streak: StreakState;
  /** `path.next_lesson_index`: how many steps of the path were done. The last time it is read (BUG-09). */
  nextIndex: number;
};

export type BaselineFields = Omit<BaselineEvent, 'id' | 'type' | 'createdAt'>;

/** Longest lesson id the protocol accepts as a `lessonBest` key. */
const MAX_LESSON_ID_LENGTH = 64;

/** True when the legacy tables hold any progress: cards, XP rows, lesson progress or a path position. */
export function hasLegacyData(s: LegacySnapshot): boolean {
  return Object.keys(s.cards).length > 0 || Object.keys(s.xpByDay).length > 0 || s.lessonProgress.length > 0 || s.nextIndex > 0;
}

const validDay = (day: string): boolean => LocalDaySchema.safeParse(day).success;
const wholeNumber = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0);

/**
 * The baseline's content from the legacy tables.
 *  - `cards`: every card in `item_state` (`dropped`: `card:<id>` for one the protocol would reject).
 *  - `completedSteps`: the ids of `steps[0 .. nextIndex - 1]` of the CURRENT path.
 *  - `xpByDay`: XP per local day (`dropped`: `xp:<day>` for a day that is not a real date).
 *  - `lessonBest`: `lesson_progress` (`dropped`: `lesson:<id>` for an unusable id or time).
 *  - `streak`: the streak row.
 */
export function baselineFromLegacy(s: LegacySnapshot, steps: readonly PathStep[]): { fields: BaselineFields; dropped: string[] } {
  const dropped: string[] = [];

  const cards: Record<string, CardJson> = {};
  for (const [itemId, card] of Object.entries(s.cards)) {
    const parsed = CardJsonSchema.safeParse(card);
    if (itemId.length > 0 && itemId.length <= 100 && parsed.success) cards[itemId] = parsed.data;
    else dropped.push(`card:${itemId}`);
  }

  const done = Math.max(0, Math.min(Math.trunc(s.nextIndex) || 0, steps.length));
  const completedSteps = steps.slice(0, done).map(stepIdOf);

  const xpByDay: Record<string, number> = {};
  for (const [day, amount] of Object.entries(s.xpByDay)) {
    if (validDay(day)) xpByDay[day] = wholeNumber(amount);
    else dropped.push(`xp:${day}`);
  }

  const lessonBest: NonNullable<BaselineEvent['lessonBest']> = {};
  for (const p of s.lessonProgress) {
    try {
      if (p.lessonId.length === 0 || p.lessonId.length > MAX_LESSON_ID_LENGTH) throw new RangeError('lesson id');
      lessonBest[p.lessonId] = { bestAccuracy: clamp01(p.bestAccuracy), completedAt: canonicalIso(p.completedAt) };
    } catch {
      dropped.push(`lesson:${p.lessonId}`);
    }
  }

  return {
    fields: {
      cards,
      completedSteps,
      xpByDay,
      lessonBest,
      streak: {
        current: wholeNumber(s.streak.current),
        longest: wholeNumber(s.streak.longest),
        lastDay: s.streak.lastDay !== null && validDay(s.streak.lastDay) ? s.streak.lastDay : null,
      },
    },
    dropped,
  };
}
