import { State } from 'ts-fsrs';
import { isDue, retrievability, type CardJson } from './fsrs';
import { isLeech } from './leech';

/**
 * "Mastered" (ADR 0012 §1): an item the learner surely knows, read off its FSRS card alone. Such an item is not
 * refreshed at a section end, not put ahead of weak items in extra practice, and not warmed up before it is due; it
 * is still reviewed whenever FSRS or the 60-day rule (`isDue`; not for a known card, ADR 0037 §1) says so, because a due card is by definition not
 * mastered. Nothing is stored: a changed constant applies to every card at once.
 *
 * The thresholds come from a simulation of a learner who always answers right (`mastery.test.ts`): a word met daily
 * inside lesson sentences crosses them at its 7th graded review, an everyday word reviewed when due at its 3rd (day
 * 37 since tier 1 is at 0.93, ADR 0037 §2), an ordinary one at its 3rd (day 40); never after two answers; and a lapse (stability back to about 2.5 days)
 * undoes it for about six correct reviews, which stands in for "no recent lapse" without storing history.
 */

/** FSRS stability (days to 90% recall) a mastered card has at least: 1.5x the 21 days at which the transliteration fades. */
export const MASTERY_MIN_STABILITY_DAYS = 30;
/** `reps` a mastered card has at least: the first exposure plus three graded answers (constituent credit counts). */
export const MASTERY_MIN_REPS = 4;
/** Retrievability at `now` a mastered card has at least. */
export const MASTERY_MIN_RETRIEVABILITY = 0.9;

/** True when the card is in review state, stable, reviewed enough, not a leech, well remembered right now, and not due. */
export function isMastered(card: CardJson, now: Date): boolean {
  return (
    card.state === State.Review &&
    card.stability >= MASTERY_MIN_STABILITY_DAYS &&
    card.reps >= MASTERY_MIN_REPS &&
    !isLeech(card) &&
    retrievability(card, now) >= MASTERY_MIN_RETRIEVABILITY &&
    !isDue(card, now)
  );
}
