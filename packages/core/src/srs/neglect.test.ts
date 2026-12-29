import { describe, expect, it } from 'vitest';
import {
  NEGLECT_BOOST,
  PRIORITY_WEIGHT,
  WARMUP_PRIORITY_WEIGHT,
  WARMUP_UNTESTED_AFTER_LESSONS,
  WELL_TESTED_GRADES,
  gradedReviews,
  lessonsCompletedAfter,
  neglectFactor,
  neglectScore,
  newCard,
  pickPracticeItems,
  pickWarmupItems,
  rankByNeglect,
  retrievability,
  review,
  type CardJson,
  type Importance,
  type ItemState,
} from './index';

const DAY = 86_400_000;
const now = new Date('2026-06-10T08:00:00Z');
const at = (day: number): Date => new Date(now.getTime() + day * DAY);
const tier3 = (): Importance => 3;

/** A reviewed card: `reps` in all, last reviewed `ago` days before `now`, due `overdue` days ago (negative: in the future). */
function state(itemId: string, opts: { reps?: number; ago?: number; overdue?: number; stability?: number; lapses?: number } = {}): ItemState {
  const { reps = 4, ago = 10, overdue = 5, stability = 2, lapses = 0 } = opts;
  const last = at(-ago);
  return {
    itemId,
    card: { ...newCard(last), state: 2, stability, reps, lapses, last_review: last.toISOString(), due: at(-overdue).toISOString() },
  };
}

describe('neglect factor (ADR 0012 §3)', () => {
  it('counts graded reviews after the first exposure', () => {
    expect(gradedReviews(newCard(now))).toBe(0);
    expect(gradedReviews(review(newCard(now), 'good', now))).toBe(0);
    expect(gradedReviews(state('x', { reps: 3 }).card)).toBe(2);
  });

  it('is x3 for a never-graded item and fades to x1 at four graded reviews', () => {
    expect(NEGLECT_BOOST).toBe(2);
    expect(WELL_TESTED_GRADES).toBe(4);
    const f = (reps: number) => neglectFactor(state('x', { reps }).card);
    expect(f(1)).toBe(3);
    expect(f(2)).toBe(2.5);
    expect(f(3)).toBe(2);
    expect(f(4)).toBe(1.5);
    expect(f(5)).toBe(1);
    expect(f(9)).toBe(1);
  });

  it('neglectScore is w x (1 - R) x factor, with the given weights', () => {
    const s = state('x', { reps: 2, stability: 10, ago: 10 });
    const r = retrievability(s.card, now);
    expect(neglectScore(s, now, () => 1)).toBeCloseTo(PRIORITY_WEIGHT[1] * (1 - r) * 2.5, 12);
    expect(neglectScore(s, now, () => 5, WARMUP_PRIORITY_WEIGHT)).toBeCloseTo(WARMUP_PRIORITY_WEIGHT[5] * (1 - r) * 2.5, 12);
  });

  it('the warm-up weights are flattened to a 2x spread, ADR 0008 priority weights untouched', () => {
    expect(WARMUP_PRIORITY_WEIGHT).toEqual({ 1: 1.7, 2: 1.4, 3: 1.2, 4: 1, 5: 0.85 });
    expect(WARMUP_PRIORITY_WEIGHT[1] / WARMUP_PRIORITY_WEIGHT[5]).toBe(2);
    expect(PRIORITY_WEIGHT).toEqual({ 1: 3, 2: 2, 3: 1.5, 4: 1, 5: 0.7 });
  });

  it('rankByNeglect: a never-graded item beats an equally forgotten well-tested one; ties as rankByPriority; input untouched', () => {
    const states = [state('tested', { reps: 9 }), state('fresh', { reps: 1 }), state('once', { reps: 2 })];
    const before = JSON.stringify(states);
    expect(rankByNeglect(states, now, tier3).map((s) => s.itemId)).toEqual(['fresh', 'once', 'tested']);
    // Same score: fewer graded first, then earlier due, then id.
    const tie = [state('b', { reps: 4, overdue: 1 }), state('a', { reps: 4, overdue: 1 }), state('c', { reps: 4, overdue: 2 }), state('d', { reps: 2, overdue: 1, stability: 2 })];
    const ranked = rankByNeglect(tie, now, tier3).map((s) => s.itemId);
    expect(ranked[0]).toBe('d');
    expect(ranked.slice(1)).toEqual(['c', 'a', 'b']);
    expect(JSON.stringify(states)).toBe(before);
  });

  it('lessonsCompletedAfter counts lessons strictly after the moment, in any order and format', () => {
    const t = now.getTime();
    expect(lessonsCompletedAfter([], t)).toBe(0);
    expect(lessonsCompletedAfter([at(1).toISOString(), t, at(-1).getTime(), 'not a date', at(2).toISOString()], t)).toBe(2);
  });
});

describe('pickWarmupItems (ADR 0012 §4)', () => {
  it('picks due items, most neglected first, capped like the practice picking', () => {
    const states = [state('a', { reps: 9 }), state('b', { reps: 1 }), state('c', { reps: 3 }), state('future', { reps: 1, overdue: -3 })];
    expect(pickWarmupItems(states, now, 3, { importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['b', 'c', 'a']);
    expect(pickWarmupItems(states, now, 2, { importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['b', 'c']);
    expect(pickWarmupItems(states, now, 0, { importanceOf: tier3 })).toEqual([]);
    expect(pickWarmupItems(Array.from({ length: 30 }, (_, i) => state(`i${i}`)), now, 99, { importanceOf: tier3 })).toHaveLength(15);
  });

  it('a never-graded item is eligible before it is due once 3 lessons were completed after it, not after 2', () => {
    const fresh = state('fresh', { reps: 1, ago: 1, overdue: -2 });
    const lessons = (n: number) => Array.from({ length: n }, (_, i) => at(-1 + (i + 1) / 24).toISOString()); // one an hour after the intro
    const pick = (n: number) => pickWarmupItems([fresh], now, 3, { importanceOf: tier3, lessonCompletedAt: lessons(n) }).map((s) => s.itemId);
    expect(WARMUP_UNTESTED_AFTER_LESSONS).toBe(3);
    expect(pick(0)).toEqual([]);
    expect(pick(2)).toEqual([]);
    expect(pick(3)).toEqual(['fresh']);
    // Lessons completed before the intro do not count; without the list nothing changes.
    expect(pickWarmupItems([fresh], now, 3, { importanceOf: tier3, lessonCompletedAt: [at(-5).toISOString(), at(-4).toISOString(), at(-3).toISOString()] })).toEqual([]);
    expect(pickWarmupItems([fresh], now, 3, { importanceOf: tier3 })).toEqual([]);
    // An item graded once is not "never graded": it waits for its due date.
    const once = state('once', { reps: 2, ago: 1, overdue: -2 });
    expect(pickWarmupItems([once], now, 3, { importanceOf: tier3, lessonCompletedAt: lessons(10) })).toEqual([]);
  });

  it('never picks a mastered item while it is not due, and picks it once it is due', () => {
    const mastered = state('known', { reps: 8, stability: 60, ago: 5, overdue: -30 });
    const dueAnyway = state('known', { reps: 8, stability: 60, ago: 5, overdue: 0 });
    expect(pickWarmupItems([mastered], now, 3, { importanceOf: tier3 })).toEqual([]);
    expect(pickWarmupItems([dueAnyway], now, 3, { importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['known']);
    // The 60-day rule: due, hence not mastered, hence picked (below the known threshold of ADR 0037 §1, 90 days since §5).
    const unseen = state('old', { reps: 8, stability: 80, ago: 61, overdue: -300 });
    expect(pickWarmupItems([unseen], now, 3, { importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['old']);
  });

  it('with equal cards the everyday word still comes first, but a neglected rare word beats a well-tested everyday one', () => {
    const tiers: Record<string, Importance> = { core: 1, rare: 5 };
    const importanceOf = (id: string) => tiers[id] ?? 3;
    expect(pickWarmupItems([state('rare'), state('core')], now, 2, { importanceOf }).map((s) => s.itemId)).toEqual(['core', 'rare']);
    expect(pickWarmupItems([state('rare', { reps: 1 }), state('core', { reps: 9 })], now, 2, { importanceOf }).map((s) => s.itemId)).toEqual(['rare', 'core']);
    // Under ADR 0008's weights alone the everyday word would win that (3 vs 0.7 x 3 = 2.1).
    expect(pickPracticeItems([state('rare', { reps: 1 }), state('core', { reps: 9 })], now, 2, { importanceOf }).map((s) => s.itemId)).toEqual(['core', 'rare']);
  });

  it('is deterministic and leaves its input alone', () => {
    const states: ItemState[] = [state('a', { reps: 2 }), state('b', { reps: 1 }), state('c')];
    const before = JSON.stringify(states);
    const a = pickWarmupItems(states, now, 3, { importanceOf: tier3 });
    expect(pickWarmupItems(states, now, 3, { importanceOf: tier3 })).toEqual(a);
    expect(JSON.stringify(states)).toBe(before);
    const card: CardJson = states[0]!.card;
    expect(card.reps).toBe(2);
  });
});
