import type { LocalDay } from './localDay';
import type { SyncEvent } from '../sync/types';
import { retrievability, type CardJson } from '../srs/fsrs';
import type { ImportanceOf } from '../srs/importance';

/** Core words below this recall probability count as "at risk". */
export const CORE_AT_RISK_R = 0.8;
/** ADR 0008 §4 target accuracy band. */
export const TARGET_BAND = { low: 0.75, high: 0.85 } as const;

export type AccuracyBand = 'below' | 'target' | 'above';

export type LearningReport = {
  /** Distinct items graded good or easy in a session of the week. */
  strengthenedWeek: number;
  /** Tier-1 items that have a card. */
  coreLearned: number;
  /** Mean retrievability of those items at `now`, 0..1; null when coreLearned is 0. */
  coreRetention: number | null;
  /** Tier-1 items with a card whose retrievability is below CORE_AT_RISK_R. */
  coreAtRisk: number;
  /** Mean `accuracy` of the week's sessions whose sessionKind is 'lesson', 'review' or 'checkpoint'; null when none. */
  accuracyWeek: number | null;
  /** below < 0.75 <= target <= 0.85 < above; null when accuracyWeek is null. */
  band: AccuracyBand | null;
};

/** below < 0.75 <= target <= 0.85 < above (the lesson recap frames a single lesson's accuracy with the same cut-offs). */
export function accuracyBandOf(accuracy: number): AccuracyBand {
  return accuracy < TARGET_BAND.low ? 'below' : accuracy <= TARGET_BAND.high ? 'target' : 'above';
}

export function learningReport(input: {
  cards: Record<string, CardJson>;
  importanceOf: ImportanceOf;
  events: readonly SyncEvent[];
  /** First and last local day of the week, inclusive (the app passes Sunday..Saturday). */
  weekFirst: LocalDay;
  weekLast: LocalDay;
  now: Date;
}): LearningReport {
  const { cards, importanceOf, events, weekFirst, weekLast, now } = input;

  // Collect tier-1 items with cards
  const coreLearned = Object.entries(cards).filter(([itemId, _card]) => importanceOf(itemId) === 1).length;

  // Calculate core retention and at-risk count
  let coreRetention: number | null = null;
  let coreAtRisk = 0;
  if (coreLearned > 0) {
    const coreCards = Object.entries(cards).filter(([itemId, _card]) => importanceOf(itemId) === 1);
    const retrievabilities = coreCards.map(([_itemId, card]) => retrievability(card, now));
    const sum = retrievabilities.reduce((a, b) => a + b, 0);
    coreRetention = sum / retrievabilities.length;
    coreAtRisk = retrievabilities.filter((r) => r < CORE_AT_RISK_R).length;
  }

  // Collect week's sessions and reviews
  const weekSessions = events.filter(
    (e): e is typeof e & { type: 'session' } =>
      e.type === 'session' && e.localDay >= weekFirst && e.localDay <= weekLast
  );

  // strengthenedWeek: distinct items graded good or easy in any session of the week
  const strengthened = new Set<string>();

  for (const session of weekSessions) {
    for (const review of session.reviews) {
      if (review.grade === 'good' || review.grade === 'easy') {
        strengthened.add(review.itemId);
      }
    }
  }

  const strengthenedWeek = strengthened.size;

  // accuracyWeek and band: mean accuracy of lesson/review/checkpoint sessions only
  const countableKinds: Set<string> = new Set(['lesson', 'review', 'checkpoint']);
  const countableSessions = weekSessions.filter((s) => countableKinds.has(s.sessionKind));

  let accuracyWeek: number | null = null;
  let band: AccuracyBand | null = null;
  if (countableSessions.length > 0) {
    const sum = countableSessions.reduce((a, s) => a + s.accuracy, 0);
    accuracyWeek = sum / countableSessions.length;
    band = accuracyBandOf(accuracyWeek);
  }

  return {
    strengthenedWeek,
    coreLearned,
    coreRetention,
    coreAtRisk,
    accuracyWeek,
    band,
  };
}
