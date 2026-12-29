import { describe, expect, it } from 'vitest';
import {
  isMastered,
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
  it('daily cap 40: tier-1 words stay above 0.90 and keep the level of the "most overdue" baseline, tier 5 is still reviewed', () => {
    // Every seed must satisfy the assertions, so the result is not a lucky draw. The table is for the first seed.
    SEEDS.forEach((seed, i) => {
      const next = simulate('new', 40, seed);
      const old = simulate('old', 40, seed);
      if (i === 0) printTable('daily cap 40', next, old);

      expect(next[1].meanR).toBeGreaterThanOrEqual(0.9);
      // ADR 0037 §5: with known cards from 90 days most of the 60-day refreshes are gone for both policies, and tier 1 keeps
      // the baseline's level (0.969 against 0.971 on one seed), well above its target of 0.93.
      expect(next[1].meanR).toBeGreaterThan(old[1].meanR - 0.005);
      expect(next[5].meanR).toBeGreaterThanOrEqual(0.6);
      expect(next[5].reviews).toBeGreaterThan(0);
      // Spare capacity lifts rare words towards everyday ones, so the tiers only have to stay in order here; the overloaded
      // test below checks that everyday words win when it matters.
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

/*
 * Decision D10 (audit SRS-01, SRS-04; ADR 0019 §3 as amended): the same year with a MIXED grade model. The learner's true
 * memory is a hidden FSRS card per item that every real retrieval updates honestly (`good` when it worked, `again` when it
 * did not, once per day: memory does not consolidate within a day). The scheduler's card is a separate one, graded by the
 * app's rules, and only it decides what is reviewed. Each day the learner plays two lessons (8 items each: 4 of the last
 * 5 days' items, 4 older ones; the exposure is a recall exercise 35%, a recognition one 45%, or an innocent word of a
 * missed sentence 20%) and one Practice session of up to 15 due items (recognition for 70% of the items under 7 days of
 * stability, recall for 70% of the rest). A recall succeeds with the true R, a recognition with 1 - (1 - R) / 2.
 *   - "before": every grade applies (recognition-only `hard`, an innocent word `hard`, several a day).
 *   - "D10":    one update per item per local day (`sameDay`), a recognition-only `hard` only when due and never on the
 *               difficulty (`recognitionOnly`), an innocent word not graded.
 * A second run plays lessons only while items are taught (days 1-60), then Practice alone: the case where a weak item is
 * reviewed mostly by recognition, so a recognition that never moved the card would leave it due for ever.
 * Recorded 2026-11-11, seed 20261005 (true R = mean true retrievability over days 300-365, all items and tier 1; reviews =
 * Practice reviews in the year; D = mean scheduler difficulty on day 365, D>=9 = share of cards at least that hard; gap =
 * mean |scheduler R - true R| over days 300-365; mastered = share `isMastered` on day 365):
 *
 *   lessons all year   true R  tier 1  reviews  D     D>=9   gap    mastered
 *   before             0.996   0.995   410      9.93  1.000  0.009  0.950
 *   D10                0.996   0.995   439      3.23  0.042  0.004  0.958
 *
 *   lessons days 1-60  true R  tier 1  reviews  D     D>=9   gap    mastered
 *   before             0.991   0.994   1144     9.34  0.783  0.024  0.983
 *   D10                0.989   0.991    942     3.35  0.075  0.002  0.975
 *
 * Since ADR 0037 (known cards leave the 60-day rule, tier 1 at 0.93), 2026-12-23, seed 20261005, lessons days 1-60:
 *   before             0.988   0.988   1034     9.22  0.767  0.026  0.983
 *   D10                0.956   0.973    538     3.42  0.033  0.006  0.917
 *
 * Seeds 1 and 2 agree (reviews: 379 -> 342 and 334 -> 328 with lessons all year; 1305 -> 891 and 1129 -> 880 without).
 * Before D10 almost every card ends at the maximum difficulty; with D10 the scheduler's R tracks true memory 2-10x more
 * closely, true retention stays within 0.004, and the Practice load is about the same with daily lessons and a fifth to a
 * third lower without them. No card is left due for ever: a due recognition still moves it.
 */

interface MixedStats {
  trueR: number;
  reviews: number;
  meanD: number;
  hardShare: number;
  gap: number;
  mastered: number;
  tier1TrueR: number;
}

function simulateMixed(policy: 'before' | 'd10', seed: number, lessonDays = DAYS): MixedStats {
  const rand = prng(seed);
  const items = makeItems();
  const tierOf = new Map(items.map((it) => [it.id, it.tier] as const));
  const importanceOf = (id: string): Importance => tierOf.get(id)!;
  const sched = new Map<string, CardJson>();
  const truth = new Map<string, { card: CardJson; day: number }>();
  const schedDay = new Map<string, number>();
  let reviews = 0;
  let sumR = 0;
  let sumR1 = 0;
  let samples = 0;
  let samples1 = 0;
  let sumGap = 0;

  const learn = (id: string, ok: boolean, day: number, now: Date) => {
    const t = truth.get(id)!;
    if (t.day === day) return;
    truth.set(id, { card: review(t.card, ok ? 'good' : 'again', now, { importance: importanceOf(id) }), day });
  };
  type Kind = 'recall' | 'recognition' | 'weak';
  const expose = (id: string, kind: Kind, day: number, now: Date) => {
    const r = retrievability(truth.get(id)!.card, now);
    if (kind === 'weak') {
      if (policy === 'before') sched.set(id, review(sched.get(id)!, 'hard', now, { importance: importanceOf(id) }));
      return;
    }
    const ok = rand() < (kind === 'recall' ? r : 1 - (1 - r) / 2);
    learn(id, ok, day, now);
    const grade = !ok ? 'again' : kind === 'recall' ? 'good' : 'hard';
    const card = sched.get(id)!;
    if (policy === 'before') {
      sched.set(id, review(card, grade, now, { importance: importanceOf(id) }));
      return;
    }
    const next = review(card, grade, now, {
      importance: importanceOf(id),
      ...(grade === 'hard' ? { recognitionOnly: true } : {}),
      ...(schedDay.get(id) === day ? { sameDay: true } : {}),
    });
    if (next.last_review !== card.last_review) schedDay.set(id, day);
    sched.set(id, next);
  };

  for (let day = 1; day <= DAYS; day++) {
    const now = new Date(START + (day - 1) * DAY_MS);
    if (day >= MEASURE_FROM_DAY) {
      for (const [id, t] of truth) {
        const tr = retrievability(t.card, now);
        sumR += tr;
        samples += 1;
        if (importanceOf(id) === 1) {
          sumR1 += tr;
          samples1 += 1;
        }
        sumGap += Math.abs(retrievability(sched.get(id)!, now) - tr);
      }
    }
    for (const it of items) {
      if (it.introDay !== day) continue;
      const first = review(newCard(now), 'good', now, { importance: it.tier });
      sched.set(it.id, first);
      schedDay.set(it.id, day);
      truth.set(it.id, { card: first, day });
    }
    const taught = items.filter((it) => truth.has(it.id));
    const recent = taught.filter((it) => it.introDay > day - 5);
    for (let lesson = 0; lesson < (day <= lessonDays ? 2 : 0); lesson++) {
      // A lesson is played a few hours after the day starts (the clock moves, the local day does not).
      const at = new Date(now.getTime() + (lesson + 1) * 3 * 3_600_000);
      const pick = (pool: readonly SimItem[]) => (pool.length > 0 ? pool[Math.floor(rand() * pool.length)]! : undefined);
      for (let k = 0; k < 8; k++) {
        const it = k < 4 ? (pick(recent) ?? pick(taught)) : pick(taught);
        if (!it) continue;
        const x = rand();
        expose(it.id, x < 0.35 ? 'recall' : x < 0.8 ? 'recognition' : 'weak', day, at);
      }
    }
    const evening = new Date(now.getTime() + 12 * 3_600_000);
    const states: ItemState[] = [...sched].map(([itemId, card]) => ({ itemId, card }));
    for (const { itemId, card } of pickPracticeItems(states, evening, SESSION_SIZE, { importanceOf })) {
      const recognitionFirst = card.stability < 7 ? 0.7 : 0.3;
      expose(itemId, rand() < recognitionFirst ? 'recognition' : 'recall', day, evening);
      reviews += 1;
    }
  }
  const end = new Date(START + DAYS * DAY_MS);
  const cards = [...sched.values()];
  return {
    trueR: sumR / samples,
    tier1TrueR: sumR1 / samples1,
    reviews,
    meanD: cards.reduce((a, c) => a + c.difficulty, 0) / cards.length,
    hardShare: cards.filter((c) => c.difficulty >= 9).length / cards.length,
    gap: sumGap / samples,
    mastered: cards.filter((c) => isMastered(c, end)).length / cards.length,
  };
}

describe('mixed grade model (decision D10: one update a day, weak evidence never raises difficulty)', { timeout: 60_000 }, () => {
  it.each([
    ['lessons all year', DAYS],
    ['lessons only while items are taught (days 1-60), then Practice alone', INTRO_DAYS],
  ])('%s: keeps difficulty honest, tracks true memory at least as well, and asks for about as many Practice reviews', (title, lessonDays) => {
    SEEDS.forEach((seed, i) => {
      const before = simulateMixed('before', seed, lessonDays);
      const d10 = simulateMixed('d10', seed, lessonDays);
      if (i === 0) {
        const f = (x: number) => x.toFixed(3);
        const row = (name: string, s: MixedStats) =>
          `  ${name.padEnd(8)} ${f(s.trueR)}  ${f(s.tier1TrueR)}  ${String(s.reviews).padStart(6)}  ${s.meanD.toFixed(2).padStart(5)}  ${f(s.hardShare)}  ${f(s.gap)}  ${f(s.mastered)}`;
        console.log([`mixed grade model, ${title}, seed ${seed}`, '  policy   true R tier1 R reviews  D      D>=9   gap    mastered', row('before', before), row('D10', d10)].join('\n'));
      }
      expect(d10.meanD).toBeLessThan(before.meanD - 1);
      expect(d10.hardShare).toBeLessThan(before.hardShare);
      expect(d10.gap).toBeLessThanOrEqual(before.gap + 0.01);
      expect(d10.tier1TrueR).toBeGreaterThanOrEqual(0.9);
      // ADR 0037 §1: a known card is no longer pulled back every 60 days. Without lessons D10's honest difficulty makes more
      // cards known than "before" (whose cards end at the maximum difficulty), so it reviews about half as often and true R
      // settles near 0.95 instead of 0.98 (0.948-0.954 over the seeds since §5 made known cards of 90 days): still above every
      // tier's target (0.93 at most).
      expect(d10.trueR).toBeGreaterThanOrEqual(Math.min(before.trueR - 0.01, 0.94));
      // Same-day credits no longer push due dates out, so Practice reviews a little more often; it stays within 15%.
      expect(d10.reviews).toBeLessThanOrEqual(before.reviews * 1.15);
    });
  });
});
