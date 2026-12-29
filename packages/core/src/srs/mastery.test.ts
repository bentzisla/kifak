import { describe, expect, it } from 'vitest';
import {
  LEECH_LAPSES,
  MASTERY_MIN_REPS,
  MASTERY_MIN_RETRIEVABILITY,
  MASTERY_MIN_STABILITY_DAYS,
  MAX_UNSEEN_DAYS,
  isDue,
  isMastered,
  newCard,
  review,
  type CardJson,
  type Grade,
  type Importance,
} from './index';

/**
 * ADR 0012 §1: the "mastered" predicate, checked against the FSRS cards of a learner who always answers right, so the
 * thresholds are pinned to what real cards look like (the table in the ADR). First exposure is a `good` at day 0 (ADR
 * 0008 §1); every later review is at the given day. Deterministic: the clock is a number added to a fixed start.
 */

const DAY = 86_400_000;
const T0 = new Date('2026-01-01T09:00:00Z').getTime();
const at = (day: number): Date => new Date(T0 + day * DAY);

/** The card after the first exposure and then one review per entry of `days` (grade `good` unless given). */
function learner(tier: Importance, days: readonly (number | [day: number, grade: Grade])[]): CardJson[] {
  const out: CardJson[] = [];
  let card = review(newCard(at(0)), 'good', at(0), { importance: tier });
  out.push(card);
  for (const step of days) {
    const [day, grade] = typeof step === 'number' ? [step, 'good' as Grade] : step;
    card = review(card, grade, at(day), { importance: tier });
    out.push(card);
  }
  return out;
}

/** Reviews exactly when FSRS makes the card due (ideal spacing), `n` times. */
function whenDue(tier: Importance, n: number): { cards: CardJson[]; days: number[] } {
  const days: number[] = [];
  let card = review(newCard(at(0)), 'good', at(0), { importance: tier });
  const cards = [card];
  for (let i = 0; i < n; i++) {
    const day = Math.max(1, Math.round((Date.parse(card.due) - T0) / DAY));
    days.push(day);
    card = review(card, 'good', at(day), { importance: tier });
    cards.push(card);
  }
  return { cards, days };
}

describe('isMastered (ADR 0012 §1)', () => {
  it('has the constants of the ADR', () => {
    expect(MASTERY_MIN_STABILITY_DAYS).toBe(30);
    expect(MASTERY_MIN_REPS).toBe(4);
    expect(MASTERY_MIN_RETRIEVABILITY).toBe(0.9);
  });

  it('a word met every day inside lesson sentences is mastered at its 7th graded review, not before', () => {
    const cards = learner(1, [1, 2, 3, 4, 5, 6, 7, 8]);
    // cards[k] = after k graded reviews, measured right after that review.
    for (let k = 0; k <= 6; k++) expect(isMastered(cards[k]!, at(k)), `after ${k} reviews`).toBe(false);
    expect(cards[6]!.reps).toBe(7);
    expect(cards[6]!.stability).toBeLessThan(MASTERY_MIN_STABILITY_DAYS);
    expect(cards[7]!.stability).toBeGreaterThanOrEqual(MASTERY_MIN_STABILITY_DAYS);
    expect(isMastered(cards[7]!, at(7))).toBe(true);
    expect(isMastered(cards[8]!, at(8))).toBe(true);
  });

  it('an everyday word reviewed when due is mastered after its 3rd review (day 37), an ordinary one after its 3rd (day 74)', () => {
    const tier1 = whenDue(1, 4);
    expect(tier1.days.slice(0, 3)).toEqual([3, 11, 37]); // tier 1 at 0.93 since ADR 0037 §2 (was 3, 9, 24)
    expect(isMastered(tier1.cards[2]!, at(11))).toBe(false); // 2 graded reviews: reps 3
    expect(isMastered(tier1.cards[3]!, at(37))).toBe(true);
    // Between reviews it stays mastered while R holds, and stops being mastered the moment it is due.
    expect(isMastered(tier1.cards[3]!, at(60))).toBe(true);
    expect(isDue(tier1.cards[3]!, at(tier1.days[3]!))).toBe(true);
    expect(isMastered(tier1.cards[3]!, at(tier1.days[3]!))).toBe(false);

    const tier3 = whenDue(3, 4);
    expect(tier3.days.slice(0, 3)).toEqual([3, 17, 74]);
    expect(tier3.cards[2]!.stability).toBeGreaterThanOrEqual(MASTERY_MIN_STABILITY_DAYS); // 57 days ...
    expect(isMastered(tier3.cards[2]!, at(40))).toBe(false); // ... but only 2 graded reviews
    expect(isMastered(tier3.cards[3]!, at(74))).toBe(true);
  });

  it('is never reached after two answers, whatever the grades', () => {
    for (const grade of ['good', 'easy'] as const) {
      const cards = learner(1, [[1, grade], [2, grade]]);
      expect(cards[2]!.reps).toBe(3);
      expect(isMastered(cards[2]!, at(2))).toBe(false);
    }
  });

  it('a lapse undoes it (stability back to a few days) until about six more correct reviews', () => {
    const before = learner(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(isMastered(before[10]!, at(10))).toBe(true);
    const cards = learner(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, [14, 'again'], 17, 20, 23, 26, 29, 32, 35]);
    const lapsed = cards[11]!;
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.stability).toBeLessThan(5);
    expect(isMastered(lapsed, at(14))).toBe(false);
    for (let k = 12; k <= 16; k++) expect(isMastered(cards[k]!, at(17 + (k - 12) * 3)), `review ${k}`).toBe(false);
    expect(isMastered(cards[17]!, at(32))).toBe(true);
  });

  it('a current leech is never mastered, a recovered one can be, and an item unseen for 60 days is due and so not mastered', () => {
    const strong = learner(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])[10]!;
    expect(isMastered({ ...strong, lapses: LEECH_LAPSES, stability: 20 }, at(10))).toBe(false);
    // Audit SRS-03: lapses never go down, so a leech is one only while its stability is under 21 days.
    expect(isMastered({ ...strong, lapses: LEECH_LAPSES, stability: 500, due: at(400).toISOString() }, at(10))).toBe(true);
    expect(isMastered({ ...strong, lapses: LEECH_LAPSES - 1, stability: 500, due: at(400).toISOString() }, at(10))).toBe(true);
    const unseen = { ...strong, stability: 80, due: at(400).toISOString() };
    expect(isMastered(unseen, at(10 + MAX_UNSEEN_DAYS - 1))).toBe(true);
    expect(isDue(unseen, at(10 + MAX_UNSEEN_DAYS))).toBe(true);
    expect(isMastered(unseen, at(10 + MAX_UNSEEN_DAYS))).toBe(false);
    // ADR 0037 §1, §5: a known card (stability >= 90 days) is not due by the 60-day rule, so it stays mastered.
    const known = { ...strong, stability: 500, due: at(400).toISOString() };
    expect(isDue(known, at(10 + MAX_UNSEEN_DAYS))).toBe(false);
    expect(isMastered(known, at(10 + MAX_UNSEEN_DAYS))).toBe(true);
  });

  it('needs the review state, enough retrievability, and a card that was reviewed', () => {
    const strong = learner(1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])[10]!;
    expect(isMastered({ ...strong, state: 1 }, at(10))).toBe(false); // learning
    expect(isMastered({ ...strong, state: 3 }, at(10))).toBe(false); // relearning
    // Stability 30 and 10 days unseen: R = (1 + 19/81 x 10/30)^-0.5 = 0.963; 60 days unseen with a far due date: 0.85.
    const s30 = { ...strong, stability: MASTERY_MIN_STABILITY_DAYS, due: at(200).toISOString() };
    expect(isMastered(s30, at(20))).toBe(true);
    expect(isMastered(s30, at(55))).toBe(false);
    expect(isMastered(newCard(at(0)), at(0))).toBe(false);
  });
});
