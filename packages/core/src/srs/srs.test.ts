import { describe, expect, it } from 'vitest';
import { replayCard } from '../sync';
import {
  LEECH_LAPSES,
  MAX_UNSEEN_DAYS,
  KNOWN_MIN_REPS,
  KNOWN_MIN_STABILITY_DAYS,
  isKnown,
  dueItems,
  isDue,
  isLeech,
  leechItems,
  newCard,
  pickPracticeItems,
  priorityScore,
  rankByPriority,
  retrievability,
  review,
  reviewFor,
  reviewPressure,
  type CardJson,
  type Grade,
  type Importance,
  type ItemState,
  warmupSizeFor,
  settleRecognitionGrade,
  isUnlearned,
} from './index';

const t0 = new Date('2026-05-01T08:00:00Z');
const days = (n: number): Date => new Date(t0.getTime() + n * 86_400_000);

describe('fsrs adapter', () => {
  it('new card is due immediately and JSON round-trips', () => {
    const c = newCard(t0);
    expect(isDue(c, t0)).toBe(true);
    expect(JSON.parse(JSON.stringify(c))).toEqual(c);
  });
  it('good schedules into the future; due logic follows', () => {
    const c = review(newCard(t0), 'good', t0);
    const revived: CardJson = JSON.parse(JSON.stringify(c));
    expect(revived.reps).toBe(1);
    expect(isDue(revived, t0)).toBe(false);
    expect(isDue(revived, days(30))).toBe(true);
    // reviewing a revived card works too
    expect(review(revived, 'easy', days(30)).reps).toBe(2);
  });
  it('has no short-term steps (decision D1): every first grade schedules whole days and leaves the review state', () => {
    const dueDays = (c: CardJson) => (Date.parse(c.due) - t0.getTime()) / 86_400_000;
    const first = (g: 'again' | 'hard' | 'good' | 'easy', importance?: 1 | 3 | 5) => review(newCard(t0), g, t0, importance ? { importance } : {});
    expect(dueDays(first('again'))).toBe(1);
    expect(dueDays(first('hard'))).toBe(2);
    expect(dueDays(first('good'))).toBe(3);
    expect(dueDays(first('easy'))).toBeGreaterThanOrEqual(4);
    // ADR 0012: "due three days later" (a day more for a rare word at retention 0.85).
    for (const tier of [1, 3] as const) expect(dueDays(first('good', tier))).toBe(3);
    expect(dueDays(first('good', 5))).toBe(4);
    expect(isDue(first('good'), new Date(t0.getTime() + 3_600_000))).toBe(false);
    for (const g of ['again', 'hard', 'good', 'easy'] as const) expect(first(g).state).toBe(2); // State.Review
  });
  it('an item not reviewed for 60 days is due even when FSRS scheduled it later (ADR 0009)', () => {
    let c = newCard(t0);
    let at = t0;
    for (let i = 0; i < 6; i++) {
      c = review(c, 'easy', at);
      at = new Date(c.due);
    }
    const last = Date.parse(c.last_review!);
    expect(Date.parse(c.due) - last).toBeGreaterThan(MAX_UNSEEN_DAYS * 86_400_000);
    expect(isDue(c, new Date(last + 59 * 86_400_000))).toBe(false);
    expect(isDue(c, new Date(last + 60 * 86_400_000))).toBe(c.stability < KNOWN_MIN_STABILITY_DAYS || c.reps < KNOWN_MIN_REPS);
  });
  it('ADR 0037 §1: a known card (stability >= 180 days, >= 5 graded days) is not due by the 60-day rule, only by FSRS', () => {
    const at = (d: number) => new Date(t0.getTime() + d * 86_400_000);
    const card = (stability: number, reps: number, dueDay: number): CardJson => ({
      ...review(newCard(t0), 'good', t0),
      stability,
      reps,
      due: at(dueDay).toISOString(),
    });
    // Due by FSRS far ahead, unseen for 90 days.
    expect(isKnown(card(200, 5, 400))).toBe(true);
    expect(isDue(card(200, 5, 400), at(90))).toBe(false);
    expect(isDue(card(200, 5, 400), at(400))).toBe(true);
    // Not known: too few graded days, or not stable enough. The 60-day rule holds.
    expect(isKnown(card(200, 4, 400))).toBe(false);
    expect(isDue(card(200, 4, 400), at(90))).toBe(true);
    expect(isKnown(card(179, 9, 400))).toBe(false);
    expect(isDue(card(179, 9, 400), at(60))).toBe(true);
  });
  it('hard lands between again and good', () => {
    const learned = review(review(newCard(t0), 'good', t0), 'good', days(1));
    const at = days(10);
    const [again, hard, good] = (['again', 'hard', 'good'] as const).map((g) => Date.parse(review(learned, g, at).due));
    expect(hard).toBeGreaterThan(again!);
    expect(hard).toBeLessThan(good!);
    expect(review(learned, 'hard', at).lapses).toBe(learned.lapses);
  });
  it('again after learning counts a lapse and returns sooner than good', () => {
    const learned = review(review(newCard(t0), 'good', t0), 'good', days(1));
    const good = review(learned, 'good', days(10));
    const again = review(learned, 'again', days(10));
    expect(again.lapses).toBe(learned.lapses + 1);
    expect(Date.parse(again.due)).toBeLessThan(Date.parse(good.due));
  });
});

describe('practice', () => {
  const mk = (itemId: string, dueOffsetDays: number): ItemState => ({
    itemId,
    card: { ...newCard(t0), due: days(dueOffsetDays).toISOString() },
  });
  it('dueItems sorts most overdue first and excludes future', () => {
    const out = dueItems([mk('b', -1), mk('a', -5), mk('f', 3), mk('c', -2)], t0);
    expect(out.map((s) => s.itemId)).toEqual(['a', 'c', 'b']);
  });
  it('pickPracticeItems takes 15 by default and never more than 25 (ADR 0037 §3)', () => {
    const many = Array.from({ length: 30 }, (_, i) => mk(`i${String(i).padStart(2, '0')}`, -i - 1));
    const picked = pickPracticeItems(many, t0);
    expect(picked).toHaveLength(15);
    expect(picked[0]?.itemId).toBe('i29');
    expect(pickPracticeItems(many, t0, 12)).toHaveLength(12);
    expect(pickPracticeItems(many, t0, 50)).toHaveLength(25);
    expect(pickPracticeItems(many.slice(0, 4), t0)).toHaveLength(4);
  });
});

/** A card in the review state, last reviewed `ago` days before `now`, with the given stability. */
const matureCard = (stability: number, ago: number, now: Date): CardJson => {
  const last = new Date(now.getTime() - ago * 86_400_000);
  return {
    ...newCard(last),
    state: 2,
    stability,
    difficulty: 5,
    reps: 5,
    scheduled_days: Math.round(stability),
    last_review: last.toISOString(),
    due: new Date(last.getTime() + stability * 86_400_000).toISOString(),
  };
};

const TIERS: Importance[] = [1, 2, 3, 4, 5];
/** Two good reviews take a new card into the review state. */
const learned = (importance?: Importance): CardJson => {
  const opts = importance === undefined ? {} : { importance };
  return review(review(newCard(t0), 'good', t0, opts), 'good', days(1), opts);
};

describe('review with an importance tier', () => {
  it('is identical to the stock scheduler when importance is omitted or 3', () => {
    for (const grade of ['again', 'hard', 'good', 'easy'] as Grade[]) {
      const base = learned();
      expect(review(base, grade, days(10), { importance: 3 })).toEqual(review(base, grade, days(10)));
      expect(review(base, grade, days(10), {})).toEqual(review(base, grade, days(10)));
    }
    expect(learned(3)).toEqual(learned());
  });
  it('an invalid tier falls back to the stock scheduler', () => {
    const base = learned();
    expect(review(base, 'good', days(10), { importance: 9 as Importance })).toEqual(review(base, 'good', days(10)));
  });
  it('higher importance schedules the next review sooner (higher target retention)', () => {
    const base = learned();
    const intervals = TIERS.map((t) => review(base, 'good', days(10), { importance: t }).scheduled_days);
    // Tiers 1 and 2 share 0.93 since ADR 0037 §2; from tier 2 down every step is longer.
    expect(intervals[1]!).toBe(intervals[0]!);
    for (let i = 2; i < intervals.length; i++) expect(intervals[i]!).toBeGreaterThan(intervals[i - 1]!);
  });
  it('only the interval differs: the memory state after the review is the same in every tier', () => {
    const base = learned();
    const states = TIERS.map((t) => review(base, 'good', days(10), { importance: t }));
    for (const c of states) {
      expect(c.stability).toBe(states[0]!.stability);
      expect(c.difficulty).toBe(states[0]!.difficulty);
      expect(c.reps).toBe(states[0]!.reps);
    }
  });
  it('does not mutate its input and survives a JSON round trip', () => {
    const base = learned(1);
    const copy = JSON.parse(JSON.stringify(base)) as CardJson;
    const next = review(base, 'again', days(10), { importance: 1 });
    expect(base).toEqual(copy);
    const again = review(JSON.parse(JSON.stringify(next)) as CardJson, 'good', days(12), { importance: 1 });
    expect(again.reps).toBe(next.reps + 1);
  });
});

describe('reviewFor', () => {
  it('binds the tier', () => {
    const base = learned();
    for (const t of TIERS) {
      expect(reviewFor(t)(base, 'good', days(10))).toEqual(review(base, 'good', days(10), { importance: t }));
    }
    expect(reviewFor()(base, 'hard', days(10))).toEqual(review(base, 'hard', days(10)));
    expect(reviewFor(3)(base, 'hard', days(10))).toEqual(review(base, 'hard', days(10)));
  });
  it('replays an event log to the same card as live reviews (replayCard review)', () => {
    const at = [t0, days(1), days(5), days(20)];
    const grades: Grade[] = ['good', 'good', 'hard', 'again'];
    for (const t of TIERS) {
      let live = newCard(at[0]!);
      at.forEach((when, i) => {
        live = review(live, grades[i]!, when, { importance: t });
      });
      const replayed = replayCard({
        reviews: at.map((when, i) => ({ itemId: 'w.x', grade: grades[i]!, at: when.toISOString() })),
        review: reviewFor(t),
      });
      expect(replayed).toEqual(live);
    }
  });
});

describe('retrievability', () => {
  it('is 0 for a card that was never reviewed', () => {
    expect(retrievability(newCard(t0), t0)).toBe(0);
    expect(retrievability(newCard(t0), days(30))).toBe(0);
    expect(retrievability({ ...matureCard(10, 1, t0), last_review: null }, t0)).toBe(0);
    expect(retrievability({ ...matureCard(10, 1, t0), last_review: 'not a date' }, t0)).toBe(0);
    expect(retrievability({ ...matureCard(10, 1, t0), stability: 0 }, t0)).toBe(0);
  });
  it('is 1 right after a review and never above 1 for a clock that runs backwards', () => {
    const c = review(newCard(t0), 'good', t0);
    expect(retrievability(c, t0)).toBe(1);
    expect(retrievability(c, new Date(t0.getTime() - 86_400_000))).toBe(1);
  });
  it('decays monotonically and stays within 0..1', () => {
    const c = matureCard(10, 0, t0);
    let prev = 1;
    for (const d of [0.5, 1, 2, 5, 10, 30, 100, 1000]) {
      const r = retrievability(c, days(d));
      expect(r).toBeLessThanOrEqual(prev);
      expect(r).toBeGreaterThan(0);
      prev = r;
    }
  });
  it('is about 0.9 after `stability` days (FSRS definition of stability)', () => {
    expect(retrievability(matureCard(20, 20, t0), t0)).toBeCloseTo(0.9, 2);
    expect(retrievability(matureCard(5, 5, t0), t0)).toBeCloseTo(0.9, 2);
  });
  it('is higher for a more stable card at the same elapsed time', () => {
    expect(retrievability(matureCard(30, 10, t0), t0)).toBeGreaterThan(retrievability(matureCard(5, 10, t0), t0));
  });
  it('uses fractional days', () => {
    const c = matureCard(10, 0, t0);
    const half = retrievability(c, new Date(t0.getTime() + 43_200_000));
    expect(half).toBeLessThan(1);
    expect(half).toBeGreaterThan(retrievability(c, days(1)));
  });
  it('a card reviewed at its tier retention is at about that retention when due', () => {
    const target: Record<Importance, number> = { 1: 0.93, 2: 0.93, 3: 0.9, 4: 0.87, 5: 0.85 };
    for (const t of TIERS) {
      const card = review(learned(t), 'good', days(10), { importance: t });
      expect(retrievability(card, new Date(card.due))).toBeCloseTo(target[t], 2);
    }
  });
});

describe('priority picking (importance-weighted)', () => {
  const withSpec = (spec: Record<string, { tier: Importance; stability: number; ago: number }>) => {
    const tiers = new Map(Object.entries(spec).map(([id, v]) => [id, v.tier] as const));
    const states: ItemState[] = Object.entries(spec).map(([itemId, v]) => ({
      itemId,
      card: matureCard(v.stability, v.ago, t0),
    }));
    return { states, importanceOf: (id: string): Importance => tiers.get(id) ?? 3 };
  };

  it('ranks by w x (1 - R) instead of overdue-ness', () => {
    // rare: forgotten more (R lower) and due earlier; core: fresher in memory but worth 3 / 0.7 times more.
    const { states, importanceOf } = withSpec({
      rare: { tier: 5, stability: 10, ago: 30 },
      core: { tier: 1, stability: 10, ago: 14 },
    });
    const [rare, core] = states as [ItemState, ItemState];
    expect(retrievability(rare.card, t0)).toBeLessThan(retrievability(core.card, t0));
    expect(Date.parse(rare.card.due)).toBeLessThan(Date.parse(core.card.due));
    expect(priorityScore(core, t0, importanceOf)).toBeGreaterThan(priorityScore(rare, t0, importanceOf));

    expect(pickPracticeItems(states, t0).map((s) => s.itemId)).toEqual(['rare', 'core']);
    expect(pickPracticeItems(states, t0, 15, { importanceOf }).map((s) => s.itemId)).toEqual(['core', 'rare']);
  });
  it('with equal tiers it equals "lowest R first" (= most overdue for the same stability)', () => {
    const { states } = withSpec({
      a: { tier: 3, stability: 10, ago: 15 },
      b: { tier: 3, stability: 10, ago: 40 },
      c: { tier: 3, stability: 10, ago: 25 },
    });
    expect(pickPracticeItems(states, t0, 15, { importanceOf: () => 3 }).map((s) => s.itemId)).toEqual(['b', 'c', 'a']);
    expect(pickPracticeItems(states, t0).map((s) => s.itemId)).toEqual(['b', 'c', 'a']);
  });
  it('only picks due items, caps at the limit and never above 25 (ADR 0037 §3)', () => {
    const many: ItemState[] = Array.from({ length: 30 }, (_, i) => ({
      itemId: `i${String(i).padStart(2, '0')}`,
      card: matureCard(10, 12 + i, t0),
    }));
    const future: ItemState = { itemId: 'future', card: matureCard(100, 1, t0) };
    const opts = { importanceOf: () => 2 as Importance };
    const picked = pickPracticeItems([...many, future], t0, 50, opts);
    expect(picked).toHaveLength(25);
    expect(picked.some((s) => s.itemId === 'future')).toBe(false);
    expect(picked[0]?.itemId).toBe('i29');
    expect(pickPracticeItems(many, t0, 4, opts)).toHaveLength(4);
    expect(pickPracticeItems([future], t0, 15, opts)).toEqual([]);
  });
  it('breaks ties by earlier due, then itemId, and does not mutate the input', () => {
    const base = matureCard(10, 20, t0);
    const earlier: CardJson = { ...base, due: new Date(Date.parse(base.due) - 3_600_000).toISOString() };
    const states: ItemState[] = [
      { itemId: 'z', card: base },
      { itemId: 'b', card: base },
      { itemId: 'a', card: base },
      { itemId: 'm', card: earlier },
    ];
    const before = JSON.stringify(states);
    expect(rankByPriority(states, t0, () => 3).map((s) => s.itemId)).toEqual(['m', 'a', 'b', 'z']);
    expect(JSON.stringify(states)).toBe(before);
  });
  it('a never-reviewed (new) card has R = 0 and so the top score for its tier', () => {
    const fresh: ItemState = { itemId: 'new', card: newCard(t0) };
    expect(priorityScore(fresh, t0, () => 1)).toBe(3);
    expect(priorityScore(fresh, t0, () => 5)).toBe(0.7);
  });
});

describe('reviewPressure', () => {
  const dueCard = (): CardJson => matureCard(10, 30, t0);
  const futureCard = (): CardJson => matureCard(100, 1, t0);
  const mkStates = (tier: Importance, n: number, prefix: string, card = dueCard): ItemState[] =>
    Array.from({ length: n }, (_, i) => ({ itemId: `${prefix}${tier}.${i}`, card: card() }));
  const tierOf = (id: string): Importance => Number(/^[a-z]+(\d)/.exec(id)![1]) as Importance;

  it('equals the due count when everything is tier 3 (or no importanceOf is given)', () => {
    const states = [...mkStates(3, 7, 'x'), ...mkStates(3, 4, 'f', futureCard)];
    expect(reviewPressure(states, t0, () => 3)).toBe(7);
    expect(reviewPressure(states, t0)).toBe(7);
    expect(reviewPressure([], t0)).toBe(0);
  });
  it('weighs due items by w / 1.5 and ignores items that are not due', () => {
    const states = [...mkStates(1, 3, 'a'), ...mkStates(2, 3, 'b'), ...mkStates(4, 3, 'd'), ...mkStates(1, 9, 'f', futureCard)];
    // 3 x 2 + 3 x (2 / 1.5) + 3 x (1 / 1.5)
    expect(reviewPressure(states, t0, tierOf)).toBeCloseTo(6 + 4 + 2, 9);
    // Without importanceOf every item counts as tier 3.
    expect(reviewPressure(states, t0)).toBe(9);
  });
  it('hits the threshold exactly despite float noise in 0.7', () => {
    // 5 x 0.7 + 5 x 1.5 + 4 x 1 = 15 = 10 x 1.5
    const states = [...mkStates(5, 5, 'a'), ...mkStates(3, 5, 'b'), ...mkStates(4, 4, 'c')];
    expect(reviewPressure(states, t0, tierOf)).toBe(10);
  });
  it('core words build pressure faster than rare ones', () => {
    expect(reviewPressure(mkStates(1, 5, 'a'), t0, tierOf)).toBe(10);
    expect(reviewPressure(mkStates(5, 5, 'a'), t0, tierOf)).toBeCloseTo((5 * 0.7) / 1.5, 9);
  });
});

describe('leeches', () => {
  const withLapses = (itemId: string, lapses: number): ItemState => ({ itemId, card: { ...newCard(t0), lapses } });
  it('an item with >= 4 lapses is a leech', () => {
    expect(LEECH_LAPSES).toBe(4);
    expect(isLeech({ ...newCard(t0), lapses: 3 })).toBe(false);
    expect(isLeech({ ...newCard(t0), lapses: 4 })).toBe(true);
    expect(isLeech({ ...newCard(t0), lapses: 9 })).toBe(true);
    expect(isLeech(newCard(t0))).toBe(false);
  });
  it('leechItems sorts by lapses descending, then itemId', () => {
    const states = [withLapses('b', 4), withLapses('ok', 2), withLapses('c', 7), withLapses('a', 4)];
    expect(leechItems(states).map((s) => s.itemId)).toEqual(['c', 'a', 'b']);
    expect(leechItems([withLapses('x', 0)])).toEqual([]);
    expect(leechItems([])).toEqual([]);
  });
  it('lapses accumulate through real reviews', () => {
    let card = learned();
    let t = 10;
    for (let i = 0; i < LEECH_LAPSES; i++) {
      expect(isLeech(card)).toBe(false);
      // Forget it, then relearn it so the next `again` is a lapse of a review-state card.
      card = review(card, 'again', days(t), { importance: 1 });
      card = review(card, 'good', days((t += 1)), { importance: 1 });
      card = review(card, 'good', days((t += 3)), { importance: 1 });
      t += 30;
    }
    expect(card.lapses).toBe(LEECH_LAPSES);
    expect(isLeech(card)).toBe(true);
  });
  it('four failures on one day are one lapse, not a leech (audit SRS-02)', () => {
    let card = learned();
    for (let h = 0; h < 4; h++) card = review(card, 'again', new Date(days(10).getTime() + h * 3_600_000), { importance: 1 });
    expect(card.lapses).toBe(1);
    expect(isLeech(card)).toBe(false);
    // The next day's failure is forgetting across an interval again.
    expect(review(card, 'again', days(11), { importance: 1 }).lapses).toBe(2);
  });
  it('a leech is a current state: back at 21 days of stability it is not one any more (audit SRS-03)', () => {
    expect(isLeech({ ...newCard(t0), lapses: 4, stability: 20.9 })).toBe(true);
    expect(isLeech({ ...newCard(t0), lapses: 4, stability: 21 })).toBe(false);
    expect(isLeech({ ...newCard(t0), lapses: 9, stability: 300 })).toBe(false);
  });
});

describe('review when the clock moved back', () => {
  it('does not throw and schedules from the last review time', () => {
    const t0 = new Date('2026-10-05T10:00:00Z');
    const card = review(newCard(t0), 'good', t0);
    const twoDaysEarlier = new Date('2026-10-03T10:00:00Z');
    const next = review(card, 'good', twoDaysEarlier);
    expect(Date.parse(next.last_review!)).toBe(t0.getTime());
    expect(next.reps).toBe(card.reps + 1);
  });
});

describe('warmupSizeFor (ADR 0019 §2)', () => {
  it('is 3 for a light queue and grows one exercise per 15 of review pressure, up to 8', () => {
    expect(warmupSizeFor(0)).toBe(3);
    expect(warmupSizeFor(7)).toBe(3);
    expect(warmupSizeFor(8)).toBe(4);
    expect(warmupSizeFor(30)).toBe(5);
    expect(warmupSizeFor(75)).toBe(8);
    expect(warmupSizeFor(400)).toBe(8);
  });
  it('treats a bad pressure as none', () => {
    expect(warmupSizeFor(Number.NaN)).toBe(3);
    expect(warmupSizeFor(-5)).toBe(3);
  });
});

describe('settleRecognitionGrade (ADR 0019 §3)', () => {
  const learning = newCard(t0);
  const known: CardJson = { ...newCard(t0), state: 2, stability: 20, reps: 4, last_review: t0.toISOString() };
  it('keeps a recognition-only hard for a card in review, and makes it good for a new or learning card', () => {
    expect(settleRecognitionGrade('hard', true, known)).toBe('hard');
    expect(settleRecognitionGrade('hard', true, learning)).toBe('good');
    expect(settleRecognitionGrade('hard', true, undefined)).toBe('good');
  });
  it('leaves every other grade alone', () => {
    expect(settleRecognitionGrade('hard', undefined, learning)).toBe('hard');
    expect(settleRecognitionGrade('again', true, known)).toBe('again');
    expect(settleRecognitionGrade('good', true, known)).toBe('good');
  });
});

describe('isUnlearned (ADR 0019 §4)', () => {
  it('is a card whose only grade was again, never a new card or one recalled once', () => {
    expect(isUnlearned(newCard(t0))).toBe(false);
    expect(isUnlearned(review(newCard(t0), 'again', t0))).toBe(true);
    expect(isUnlearned(review(newCard(t0), 'good', t0))).toBe(false);
    expect(isUnlearned(review(newCard(t0), 'hard', t0))).toBe(false);
    expect(isUnlearned(review(review(newCard(t0), 'again', t0), 'good', new Date(t0.getTime() + 600_000)))).toBe(false);
  });
});

describe('decision D10: weak evidence and one update a day (ADR 0019 §3 as amended)', () => {
  const t0 = new Date('2026-10-01T08:00:00Z');
  const days = (n: number, h = 0) => new Date(t0.getTime() + n * 86_400_000 + h * 3_600_000);
  const learned = review(review(newCard(t0), 'good', t0), 'good', days(3));

  it('a second grade on the same day changes nothing', () => {
    for (const grade of ['hard', 'good', 'easy'] as const) {
      expect(review(learned, grade, days(3, 5), { sameDay: true })).toBe(learned);
    }
  });

  it('a same-day again only brings the due date to a day from now, without a lapse or a new review', () => {
    const now = days(3, 5);
    const next = review(learned, 'again', now, { sameDay: true });
    expect(next).toEqual({ ...learned, due: new Date(now.getTime() + 86_400_000).toISOString() });
    // A card already due sooner keeps its date.
    const soon = { ...learned, due: days(3, 10).toISOString() };
    expect(review(soon, 'again', now, { sameDay: true })).toBe(soon);
  });

  it('sameDay never holds back the first grade of a new card', () => {
    expect(review(newCard(t0), 'good', t0, { sameDay: true })).toEqual(review(newCard(t0), 'good', t0));
  });

  it('a recognition-only hard does nothing before the card is due', () => {
    expect(isDue(learned, days(4))).toBe(false);
    expect(review(learned, 'hard', days(4), { recognitionOnly: true })).toBe(learned);
  });

  it('a recognition-only hard on a due card moves the schedule and keeps the difficulty', () => {
    const at = new Date(learned.due);
    const plain = review(learned, 'hard', at);
    const weak = review(learned, 'hard', at, { recognitionOnly: true });
    expect(plain.difficulty).toBeGreaterThan(learned.difficulty);
    expect(weak.difficulty).toBe(learned.difficulty);
    expect(weak.stability).toBeGreaterThan(learned.stability);
    expect(weak.reps).toBe(learned.reps + 1);
    expect(Date.parse(weak.due)).toBeGreaterThan(at.getTime());
  });

  it('a replay applies the same rules from the sessions’ local days and the recognitionOnly flag', () => {
    const at = (d: Date) => d.toISOString();
    const replayed = replayCard({
      reviews: [
        { itemId: 'w.x', grade: 'good', at: at(t0), day: '2026-10-01' },
        { itemId: 'w.x', grade: 'hard', at: at(days(0, 6)), day: '2026-10-01' },
        { itemId: 'w.x', grade: 'again', at: at(days(0, 9)), day: '2026-10-01' },
        { itemId: 'w.x', grade: 'hard', at: at(days(1)), day: '2026-10-02', recognitionOnly: true },
        { itemId: 'w.x', grade: 'good', at: at(days(3)), day: '2026-10-04' },
      ],
    });
    let live = review(newCard(t0), 'good', t0);
    live = review(live, 'hard', days(0, 6), { sameDay: true });
    live = review(live, 'again', days(0, 9), { sameDay: true });
    live = review(live, 'hard', days(1), { recognitionOnly: true });
    live = review(live, 'good', days(3));
    expect(replayed).toEqual(live);
    expect(live.reps).toBe(2);
    expect(live.lapses).toBe(0);
  });
});

describe('a miss only in recognition exercises (bug hunt 2026-11-29)', () => {
  const t = new Date('2026-12-01T08:00:00Z');
  const at = (n: number): Date => new Date(t.getTime() + n * 86_400_000);
  let strong = review(newCard(t), 'good', t);
  for (const n of [3, 10, 25]) strong = review(strong, 'good', at(n));

  it('on a well-known card: no lapse, same stability and difficulty, due by tomorrow', () => {
    expect(strong.stability).toBeGreaterThanOrEqual(7);
    const next = review(strong, 'again', at(30), { recognitionOnly: true });
    expect(next.lapses).toBe(strong.lapses);
    expect(next.stability).toBe(strong.stability);
    expect(next.difficulty).toBe(strong.difficulty);
    expect(next.last_review).toBe(strong.last_review);
    expect(Date.parse(next.due)).toBe(at(31).getTime());
  });

  it('a recall miss is still a lapse', () => {
    const next = review(strong, 'again', at(30));
    expect(next.lapses).toBe(strong.lapses + 1);
    expect(next.difficulty).toBeGreaterThan(strong.difficulty);
  });

  it('on a card that is not well known yet: a plain again', () => {
    const young = review(newCard(t), 'again', t);
    expect(young.stability).toBeLessThan(7);
    expect(review(young, 'again', at(3), { recognitionOnly: true })).toEqual(review(young, 'again', at(3)));
  });

  it('replays the same way from the event log', () => {
    const reviews = [
      { itemId: 'w.x', grade: 'good' as const, at: t.toISOString(), day: '2026-12-01' },
      ...[3, 10, 25].map((n) => ({ itemId: 'w.x', grade: 'good' as const, at: at(n).toISOString(), day: at(n).toISOString().slice(0, 10) })),
      { itemId: 'w.x', grade: 'again' as const, at: at(30).toISOString(), day: at(30).toISOString().slice(0, 10), recognitionOnly: true as const },
    ];
    expect(replayCard({ reviews })).toEqual(review(strong, 'again', at(30), { recognitionOnly: true }));
  });
});
