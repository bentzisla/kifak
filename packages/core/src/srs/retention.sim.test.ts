import { describe, expect, it } from 'vitest';
import {
  newCard,
  pickPracticeItems,
  retrievability,
  review,
  type CardJson,
  type Importance,
  type ItemState,
} from './index';

/**
 * ADR 0008 §2 simulation: one learner, 365 days, 120 items (24 per importance tier) introduced over the first
 * 60 days. Every day the learner reviews up to `dailyCap` items, picked by `pickPracticeItems` in sessions of
 * 15. The learner recalls an item with probability = its true retrievability, so the model is perfectly
 * calibrated and only the scheduling policy differs:
 *   - "new": per-tier retention (0.95 ... 0.85) + priority picking `w x (1 - R)`;
 *   - "old": every card at retention 0.9 + "most overdue first".
 * Deterministic: seeded PRNG, the clock is only a number added to a fixed start.
 *
 * Recorded 2026-10-23, after decision D1 (no FSRS short-term steps: a first `good` is due in 3 days, not 10 minutes),
 * seed 20261005; R = mean over days 300-365, reviews = whole year; in brackets the run with short-term steps on:
 *
 *   daily cap 40   R new          R old          rev new     rev old
 *   tier 1         0.986 (0.988)  0.983 (0.986)  442 (368)   247 (199)
 *   tier 2         0.989 (0.990)  0.981 (0.980)  242 (265)   241 (291)
 *   tier 3         0.983 (0.979)  0.980 (0.986)  261 (264)   260 (216)
 *   tier 4         0.985 (0.975)  0.982 (0.983)  196 (253)   235 (231)
 *   tier 5         0.973 (0.989)  0.985 (0.974)  218 (180)   219 (289)
 *   all                                          1359 (1330) 1202 (1226)
 *
 *   daily cap 2    R new          R old          rev new     rev old
 *   tier 1         0.978 (0.979)  0.946 (0.929)  166 (142)   162 (198)
 *   tier 2         0.965 (0.967)  0.952 (0.957)  140 (161)   130 (136)
 *   tier 3         0.940 (0.940)  0.946 (0.946)  108 (160)   142 (144)
 *   tier 4         0.923 (0.931)  0.936 (0.935)  223 (165)   159 (126)
 *   tier 5         0.850 (0.841)  0.939 (0.946)   87 (100)   131 (124)
 *   all                                           724 (728)   724 (728)
 *
 * Every assertion holds for every seed with either setting. With spare capacity (cap 40) every tier sits well above its
 * target retention (0.95 ... 0.85), since the 60-day rule and the free capacity keep reviewing; only the overloaded
 * learner shows the tiers in order (0.978 > 0.965 > 0.940 > 0.923 > 0.850).
 */

// The core tsconfig has no DOM or node lib, so `console` is declared here (vitest prints it).
declare const console: { log(...args: unknown[]): void };

const DAY_MS = 86_400_000;
const START = new Date('2026-01-01T09:00:00Z').getTime();
const DAYS = 365;
const ITEMS_PER_TIER = 24;
const INTRO_DAYS = 60;
const TIERS: readonly Importance[] = [1, 2, 3, 4, 5];
/** Measured over days 300-365 (1-based). */
const MEASURE_FROM_DAY = 300;
const SESSION_SIZE = 15;
const SEEDS = [20261005, 1, 2];

/** mulberry32 */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface SimItem {
  id: string;
  tier: Importance;
  /** 1-based day the item is first taught. */
  introDay: number;
}

/** 120 items, taught two per day over the first 60 days, tiers interleaved so every tier spans the whole period. */
function makeItems(): SimItem[] {
  const n = TIERS.length * ITEMS_PER_TIER;
  return Array.from({ length: n }, (_, i) => {
    const tier = TIERS[i % TIERS.length]!;
    return {
      id: `t${tier}.${String(Math.floor(i / TIERS.length)).padStart(2, '0')}`,
      tier,
      introDay: 1 + Math.floor((i * INTRO_DAYS) / n),
    };
  });
}

interface TierStats {
  /** Mean R of the tier's taught items, sampled at the start of every day in the measure window. */
  meanR: number;
  /** Practice reviews over the whole year (first exposure not counted). */
  reviews: number;
}

function simulate(policy: 'new' | 'old', dailyCap: number, seed: number): Record<Importance, TierStats> {
  const rand = prng(seed);
  const items = makeItems();
  const tierOf = new Map(items.map((it) => [it.id, it.tier] as const));
  const importanceOf = (id: string): Importance => tierOf.get(id)!;
  const states = new Map<string, CardJson>();
  const grade = (card: CardJson, ok: boolean, tier: Importance, now: Date): CardJson =>
    policy === 'new'
      ? review(card, ok ? 'good' : 'again', now, { importance: tier })
      : review(card, ok ? 'good' : 'again', now);

  const sumR = new Map<Importance, number>(TIERS.map((t) => [t, 0]));
  const samples = new Map<Importance, number>(TIERS.map((t) => [t, 0]));
  const reviews = new Map<Importance, number>(TIERS.map((t) => [t, 0]));
  const bump = (m: Map<Importance, number>, t: Importance, by = 1) => m.set(t, m.get(t)! + by);

  for (let day = 1; day <= DAYS; day++) {
    const now = new Date(START + (day - 1) * DAY_MS);

    if (day >= MEASURE_FROM_DAY) {
      for (const it of items) {
        const card = states.get(it.id);
        if (!card) continue;
        bump(sumR, it.tier, retrievability(card, now));
        bump(samples, it.tier);
      }
    }

    // First exposure: graded `good` (ADR 0008 §1).
    for (const it of items) {
      if (it.introDay === day) states.set(it.id, grade(newCard(now), true, it.tier, now));
    }

    let done = 0;
    while (done < dailyCap) {
      const itemStates: ItemState[] = [...states].map(([itemId, card]) => ({ itemId, card }));
      const picked = pickPracticeItems(
        itemStates,
        now,
        Math.min(SESSION_SIZE, dailyCap - done),
        policy === 'new' ? { importanceOf } : {},
      );
      if (picked.length === 0) break;
      for (const { itemId, card } of picked) {
        const tier = importanceOf(itemId);
        const ok = rand() < retrievability(card, now);
        states.set(itemId, grade(card, ok, tier, now));
        bump(reviews, tier);
      }
      done += picked.length;
    }
  }

  return Object.fromEntries(
    TIERS.map((t) => [t, { meanR: sumR.get(t)! / samples.get(t)!, reviews: reviews.get(t)! }]),
  ) as Record<Importance, TierStats>;
}

function printTable(title: string, next: Record<Importance, TierStats>, old: Record<Importance, TierStats>): void {
  const f = (x: number) => x.toFixed(3);
  const rows = TIERS.map(
    (t) =>
      `  ${t}     ${f(next[t].meanR)}   ${f(old[t].meanR)}   ${String(next[t].reviews).padStart(7)}   ${String(old[t].reviews).padStart(7)}`,
  );
  const total = (r: Record<Importance, TierStats>) => TIERS.reduce((a, t) => a + r[t].reviews, 0);
  console.log(
    [
      `${title} (R = mean over days 300-365, reviews = whole year)`,
      '  tier  R new   R old   rev new   rev old',
      ...rows,
      `  all                      ${String(total(next)).padStart(7)}   ${String(total(old)).padStart(7)}`,
    ].join('\n'),
  );
}

describe('retention simulation (365 days, 120 items, 24 per tier)', { timeout: 30_000 }, () => {
  it('daily cap 40: tier-1 words stay above 0.90 and beat the "most overdue" baseline, tier 5 is still reviewed', () => {
    // Every seed must satisfy the assertions, so the result is not a lucky draw. The table is for the first seed.
    SEEDS.forEach((seed, i) => {
      const next = simulate('new', 40, seed);
      const old = simulate('old', 40, seed);
      if (i === 0) printTable('daily cap 40', next, old);

      expect(next[1].meanR).toBeGreaterThanOrEqual(0.9);
      expect(next[1].meanR).toBeGreaterThan(old[1].meanR);
      expect(next[5].meanR).toBeGreaterThanOrEqual(0.6);
      expect(next[5].reviews).toBeGreaterThan(0);
      // With spare capacity the 60-day refresh (ADR 0009) lifts rare words to about the level of everyday ones, so
      // the tiers only have to stay level here; the overloaded test below checks that everyday words win when it matters.
      expect(next[1].meanR).toBeGreaterThan(next[5].meanR - 0.005);
    });
  });

  it('overloaded learner (cap 2 a day, below the ~2.7 average demand): priority picking protects the everyday words', () => {
    SEEDS.forEach((seed, i) => {
      const next = simulate('new', 2, seed);
      const old = simulate('old', 2, seed);
      if (i === 0) printTable('daily cap 2', next, old);

      expect(next[1].meanR).toBeGreaterThan(old[1].meanR);
      expect(next[1].meanR).toBeGreaterThan(next[5].meanR);
      // The price is paid by the rare words, which still get reviewed.
      expect(next[5].meanR).toBeLessThan(old[5].meanR);
      expect(next[5].meanR).toBeGreaterThanOrEqual(0.6);
      expect(next[5].reviews).toBeGreaterThan(0);
    });
  });

  it('is deterministic', () => {
    expect(simulate('new', 40, 7)).toEqual(simulate('new', 40, 7));
  });
});
