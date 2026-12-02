import { describe, expect, it } from 'vitest';
import {
  addLocalDays, continueAction, emptyStreak, recordActivity, stepStatus,
  type PathStep, type StreakState,
} from '../progress';
import { newCard, review, reviewFor, type CardJson, type Grade } from '../srs';
import {
  deriveCards, deriveCompletedSteps, deriveLessonBest, derivePath, deriveStreak, deriveSummary, deriveXpByDay,
  deriveIntroduced, deriveSectionRefreshes, isTestOutCompletion, MERGED_ITEMS, mergedItemId, mergePrefs, parseStepId, replayCard, stepIdOf,
  type AccountPrefs, type BaselineEvent, type PrefsEvent, type ReviewEntry, type SessionEvent, type SyncEvent,
} from './index';
import { sortEvents, uniqueEvents } from './order';

// ---- fixed-data builders (no clock: every instant is written out) ----

const pad = (n: number): string => String(n).padStart(2, '0');
const at = (day: string, h = 9, m = 0, s = 0): string => `${day}T${pad(h)}:${pad(m)}:${pad(s)}.000Z`;

function session(id: string, createdAt: string, over: Partial<SessionEvent> = {}): SessionEvent {
  return {
    id, type: 'session', createdAt, sessionKind: 'lesson', completedStep: false,
    localDay: createdAt.slice(0, 10), xp: 10, accuracy: 0.9, reviews: [], ...over,
  };
}
function baseline(id: string, createdAt: string, over: Partial<BaselineEvent> = {}): BaselineEvent {
  return { id, type: 'baseline', createdAt, cards: {}, completedSteps: [], xpByDay: {}, ...over };
}
function prefsEvent(id: string, updatedAt: string, values: Partial<AccountPrefs>, createdAt = updatedAt): PrefsEvent {
  return { id, type: 'prefs', createdAt, updatedAt, values };
}
const rev = (itemId: string, grade: Grade, when: string, latencyMs?: number): ReviewEntry =>
  ({ itemId, grade, at: when, ...(latencyMs === undefined ? {} : { latencyMs }) });

/** What a replay means, written the slow way: fold FSRS over the reviews in the given (already sorted) order. */
/**
 * The reviews applied in order, as one device would live: a review on the same day (the UTC date, as `session` writes
 * `localDay`) as the last one that changed the card is `sameDay` (decision D10); the start card's own day is not known.
 */
function fold(start: CardJson, reviews: readonly ReviewEntry[]): CardJson {
  let lastDay: string | undefined;
  return reviews.reduce((card, r) => {
    const day = r.at.slice(0, 10);
    const next = review(card, r.grade, new Date(r.at), day === lastDay ? { sameDay: true } : {});
    if (next.last_review !== card.last_review) lastDay = day;
    return next;
  }, start);
}

const BASE_PREFS: AccountPrefs = {
  addressGender: 'm', includeSection0: true, dailyGoalMinutes: 10, translit: null, speechCheck: true,
};

// ---- a tiny seeded PRNG (mulberry32), so the property tests are deterministic and need no dependency ----

function rng(seed: number) {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number): number => Math.floor(next() * n);
  return {
    next,
    int,
    chance: (p: number): boolean => next() < p,
    pick: <T,>(items: readonly T[]): T => items[int(items.length)]!,
    shuffle: <T,>(items: readonly T[]): T[] => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = int(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// ---- stepId ----

describe('stepIdOf / parseStepId', () => {
  it('writes lesson and checkpoint ids', () => {
    expect(stepIdOf({ kind: 'lesson', lessonId: 'u01.l3' })).toBe('lesson:u01.l3');
    expect(stepIdOf({ kind: 'checkpoint', unitId: 'u05' })).toBe('checkpoint:u05');
  });
  it('round-trips path steps and parses unit tests', () => {
    const steps: PathStep[] = [
      { kind: 'lesson', lessonId: 'u12.l5' },
      { kind: 'checkpoint', unitId: 'u05' },
    ];
    for (const s of steps) expect(parseStepId(stepIdOf(s))).toEqual(s);
    expect(parseStepId('unittest:u12')).toEqual({ kind: 'unittest', unitId: 'u12' });
  });
  it('rejects anything else', () => {
    for (const bad of ['', 'lesson', 'lesson:', 'lesson:a:b', 'lesson: u01.l1', 'quiz:u01', 'u01.l1']) {
      expect(parseStepId(bad), bad).toBeUndefined();
    }
  });
});

// ---- mergeEvents ----

/** Set union by id, sorted by (createdAt, id): what two devices converge on. The app's sync engine does the same; no production code needs it. */
const mergeEvents = (a: readonly SyncEvent[], b: readonly SyncEvent[]): SyncEvent[] => sortEvents(uniqueEvents([...a, ...b]));


describe('mergeEvents', () => {
  const s1 = session('s1', at('2026-09-01', 8));
  const s2 = session('s2', at('2026-09-01', 9));
  const s3 = session('s3', at('2026-09-02', 7));

  it('unions by id and sorts by (createdAt, id)', () => {
    const merged = mergeEvents([s3, s1], [s2, { ...s1 }]);
    expect(merged.map((e) => e.id)).toEqual(['s1', 's2', 's3']);
  });
  it('breaks createdAt ties by id', () => {
    const a = session('b-id', at('2026-09-01'));
    const b = session('a-id', at('2026-09-01'));
    expect(mergeEvents([a], [b]).map((e) => e.id)).toEqual(['a-id', 'b-id']);
    expect(mergeEvents([b], [a]).map((e) => e.id)).toEqual(['a-id', 'b-id']);
  });
  it('orders by instant, not by how the timestamp is written', () => {
    const early = session('x', '2026-09-01T09:00:00Z');
    const late = session('y', '2026-09-01T09:00:00.500Z');
    expect(mergeEvents([late], [early]).map((e) => e.id)).toEqual(['x', 'y']);
  });
  it('keeps the first occurrence of a repeated id', () => {
    const first = session('s1', at('2026-09-01'), { xp: 10 });
    const second = session('s1', at('2026-09-01'), { xp: 99 });
    expect((mergeEvents([first], [second])[0] as SessionEvent).xp).toBe(10);
  });
  it('does not mutate its inputs', () => {
    const a = deepFreeze([s2, s1]);
    const b = deepFreeze([s3]);
    expect(() => mergeEvents(a, b)).not.toThrow();
    expect(a.map((e) => e.id)).toEqual(['s2', 's1']);
  });
});

// ---- replayCard ----

describe('replayCard', () => {
  const r1 = rev('w.marhaba', 'good', at('2026-09-01', 9));
  const r2 = rev('w.marhaba', 'again', at('2026-09-03', 9));
  const r3 = rev('w.marhaba', 'easy', at('2026-09-10', 9));

  it('is undefined with no baseline and no reviews', () => {
    expect(replayCard({ reviews: [] })).toBeUndefined();
  });
  it('starts a new card at the first review when there is no baseline', () => {
    const expected = fold(newCard(new Date(r1.at)), [r1, r2, r3]);
    expect(replayCard({ reviews: [r3, r1, r2] })).toEqual(expected);
  });
  it('returns the baseline card untouched when no review is newer', () => {
    const card = fold(newCard(new Date(at('2026-08-01'))), [rev('w.marhaba', 'good', at('2026-08-02'))]);
    expect(replayCard({ baseline: { card, at: at('2026-09-05') }, reviews: [r1, r2] })).toBe(card);
  });
  it('applies only the reviews after the baseline, never one at the same instant', () => {
    const card = fold(newCard(new Date(at('2026-08-01'))), [rev('w.marhaba', 'good', at('2026-08-02'))]);
    const atBaseline = rev('w.marhaba', 'again', at('2026-09-05', 12));
    const result = replayCard({
      baseline: { card, at: at('2026-09-05', 12) },
      reviews: [r1, r2, atBaseline, r3],
    });
    expect(result).toEqual(fold(card, [r3]));
  });
  it('does not depend on the order of the reviews, even for reviews at the same instant', () => {
    const t = at('2026-09-01', 9);
    const reviews = [
      rev('w.ahlan', 'good', t, 900),
      rev('w.ahlan', 'again', t, 400),
      rev('w.ahlan', 'good', t, 300),
      rev('w.ahlan', 'good', t),
      rev('w.ahlan', 'hard', at('2026-09-02', 9)),
    ];
    const expected = replayCard({ reviews });
    const r = rng(11);
    for (let i = 0; i < 20; i++) expect(replayCard({ reviews: r.shuffle(reviews) })).toEqual(expected);
  });
  it('uses the injected review function, in order, with each review time', () => {
    const calls: string[] = [];
    const custom = (card: CardJson, grade: Grade, now: Date): CardJson => {
      calls.push(`${grade}@${now.toISOString()}`);
      return { ...card, reps: card.reps + 10 };
    };
    const result = replayCard({ reviews: [r3, r1, r2], review: custom });
    expect(calls).toEqual([`good@${r1.at}`, `again@${r2.at}`, `easy@${r3.at}`]);
    expect(result?.reps).toBe(30);
  });
  it('skips reviews with an unparseable time or an unknown grade', () => {
    const bad = [
      { itemId: 'w.marhaba', grade: 'good', at: 'not a date' },
      { itemId: 'w.marhaba', grade: 'perfect', at: at('2026-09-02') },
    ] as unknown as ReviewEntry[];
    expect(replayCard({ reviews: bad })).toBeUndefined();
    expect(replayCard({ reviews: [...bad, r1] })).toEqual(fold(newCard(new Date(r1.at)), [r1]));
  });
});

// ---- deriveCards ----

describe('deriveCards', () => {
  const t1 = at('2026-09-05', 8);
  const t2 = at('2026-09-12', 8);
  const cardAt = (when: string, grades: Grade[]): CardJson =>
    grades.reduce((c, g, i) => review(c, g, new Date(Date.parse(when) + (i + 1) * 3_600_000)), newCard(new Date(when)));

  it('uses the latest baseline per item and replays only the reviews after it', () => {
    const card1 = cardAt(at('2026-09-01'), ['good']);
    const card2 = cardAt(at('2026-09-08'), ['good', 'good']);
    const onlyEarly = cardAt(at('2026-09-02'), ['hard']);
    const b1 = baseline('b1', t1, { cards: { 'w.marhaba': card1, 'w.shukran': onlyEarly } });
    const b2 = baseline('b2', t2, { cards: { 'w.marhaba': card2 } });
    const between = rev('w.marhaba', 'again', at('2026-09-09'));
    const after = rev('w.marhaba', 'good', at('2026-09-15'));
    const events = [session('s1', at('2026-09-09'), { reviews: [between] }), session('s2', at('2026-09-15'), { reviews: [after] })];

    const cards = deriveCards([...events, b2, b1]);
    expect(cards['w.marhaba']).toEqual(fold(card2, [after]));
    // b2 does not mention w.shukran, so b1's card stays the latest one for it.
    expect(cards['w.shukran']).toEqual(onlyEarly);
    expect(deriveCards([b1, b2, ...events])).toEqual(cards);
  });
  it('two devices: a later but less advanced baseline keeps the other device card and reviews', () => {
    // Device A studied the item a lot and uploaded a baseline on 09-05. Device B joined later with a thin card
    // (one review) and uploaded its baseline on 09-12. Both keep reviewing afterwards.
    const cardA = cardAt(at('2026-09-01'), ['good', 'good', 'good', 'hard']);
    const cardB = cardAt(at('2026-09-10'), ['good']);
    const bA = baseline('bA', t1, { cards: { 'w.ahlan': cardA } });
    const bB = baseline('bB', t2, { cards: { 'w.ahlan': cardB } });
    const fromA = rev('w.ahlan', 'good', at('2026-09-08'));
    const fromB = rev('w.ahlan', 'good', at('2026-09-14'));
    const events = [
      session('sA', fromA.at, { reviews: [fromA] }),
      session('sB', fromB.at, { reviews: [fromB] }),
    ];
    const expected = fold(cardA, [fromA, fromB]);
    expect(deriveCards([bA, bB, ...events])['w.ahlan']).toEqual(expected);
    expect(deriveCards([...events, bB, bA])['w.ahlan']).toEqual(expected);
    expect(expected.reps).toBe(cardA.reps + 2);
  });
  it('two devices: with equal reps the card reviewed last wins, then the later baseline', () => {
    const early = cardAt(at('2026-09-01'), ['good']);
    const late = cardAt(at('2026-09-03'), ['good']);
    const bEarly = baseline('b1', t2, { cards: { 'w.shi': early } });
    const bLate = baseline('b2', t1, { cards: { 'w.shi': late } });
    expect(deriveCards([bEarly, bLate])['w.shi']).toEqual(late);
    expect(deriveCards([bLate, bEarly])['w.shi']).toEqual(late);
  });
  it('breaks a baseline tie on id', () => {
    const cardA = cardAt(at('2026-09-01'), ['good']);
    const cardB = cardAt(at('2026-09-01'), ['again']);
    const a = baseline('a', t1, { cards: { 'w.ya': cardA } });
    const b = baseline('b', t1, { cards: { 'w.ya': cardB } });
    expect(deriveCards([a, b])['w.ya']).toEqual(cardB);
    expect(deriveCards([b, a])['w.ya']).toEqual(cardB);
  });
  it('equals replaying the same reviews on the baseline card', () => {
    const card = cardAt(at('2026-09-01'), ['good', 'hard']);
    const reviews = [
      rev('c.kif_halak', 'good', at('2026-09-14', 9)),
      rev('c.kif_halak', 'easy', at('2026-09-20', 9), 700),
      rev('c.kif_halak', 'again', at('2026-09-25', 9)),
    ];
    const events = [
      baseline('b1', t2, { cards: { 'c.kif_halak': card } }),
      session('s1', at('2026-09-14', 9), { reviews: [reviews[0]!] }),
      session('s2', at('2026-09-20', 9), { reviews: [reviews[1]!] }),
      session('s3', at('2026-09-25', 9), { reviews: [reviews[2]!] }),
    ];
    expect(deriveCards(events)['c.kif_halak']).toEqual(fold(card, reviews));
  });
  it('creates cards from reviews alone and leaves untouched items out', () => {
    const r = rev('w.shway', 'good', at('2026-09-01'));
    const cards = deriveCards([session('s1', at('2026-09-01'), { reviews: [r] }), prefsEvent('p1', at('2026-09-01'), {})]);
    expect(Object.keys(cards)).toEqual(['w.shway']);
    expect(cards['w.shway']).toEqual(fold(newCard(new Date(r.at)), [r]));
  });
  it('computes only the requested items', () => {
    const events = [
      session('s1', at('2026-09-01'), { reviews: [rev('w.ya', 'good', at('2026-09-01')), rev('w.inta', 'good', at('2026-09-01', 10))] }),
      baseline('b1', t1, { cards: { 'w.shi': newCard(new Date(t1)) } }),
    ];
    const all = deriveCards(events);
    expect(Object.keys(all).sort()).toEqual(['w.inta', 'w.shi', 'w.ya']);
    expect(deriveCards(events, { itemIds: new Set(['w.ya', 'w.shi', 'w.missing']) })).toEqual({
      'w.ya': all['w.ya'],
      'w.shi': all['w.shi'],
    });
  });
  it('never counts a repeated event twice', () => {
    const s = session('s1', at('2026-09-01'), { reviews: [rev('w.ya', 'good', at('2026-09-01'))] });
    expect(deriveCards([s, { ...s }, s])).toEqual(deriveCards([s]));
  });
  it('passes the review function through', () => {
    const s = session('s1', at('2026-09-01'), { reviews: [rev('w.ya', 'good', at('2026-09-01'))] });
    const cards = deriveCards([s], { review: (card) => ({ ...card, reps: 99 }) });
    expect(cards['w.ya']?.reps).toBe(99);
  });
  it('treats an item id like __proto__ as plain data', () => {
    const s = session('s1', at('2026-09-01'), { reviews: [rev('__proto__', 'good', at('2026-09-01'))] });
    const cards = deriveCards([s]);
    expect(Object.getPrototypeOf(cards)).toBe(Object.prototype);
    expect(Object.keys(cards)).toEqual(['__proto__']);
  });
});

// ---- completed steps, lesson best, path ----

describe('deriveCompletedSteps / deriveLessonBest', () => {
  const events: SyncEvent[] = [
    baseline('b1', at('2026-09-05'), {
      completedSteps: ['lesson:u01.l1', 'lesson:u01.l2', 'checkpoint:u01'],
      lessonBest: { 'u01.l1': { bestAccuracy: 0.8, completedAt: at('2026-09-02') } },
    }),
    session('s1', at('2026-09-06'), { stepId: 'lesson:u01.l2', completedStep: true, accuracy: 0.95 }),
    session('s2', at('2026-09-07'), { stepId: 'lesson:u02.l1', completedStep: true, accuracy: 0.7 }),
    session('s3', at('2026-09-08'), { stepId: 'lesson:u02.l1', completedStep: true, accuracy: 0.9 }),
    session('s4', at('2026-09-09'), { stepId: 'lesson:u02.l2', completedStep: false, accuracy: 0.6 }),
    session('s5', at('2026-09-10'), { sessionKind: 'review', completedStep: true, accuracy: 1 }),
    session('s6', at('2026-09-11'), { stepId: 'lesson:u01.l1', completedStep: false, accuracy: 0.85 }),
    // Section refreshes (ADR 0009 §3): reviews anchored to the step that ends the section. Never a lesson play.
    session('s7', at('2026-09-12'), { sessionKind: 'review', stepId: 'checkpoint:u01', completedStep: false, accuracy: 1 }),
    session('s8', at('2026-09-13'), { sessionKind: 'review', stepId: 'lesson:u02.l2', completedStep: false, accuracy: 1 }),
    session('s9', at('2026-09-14'), { sessionKind: 'review', stepId: 'checkpoint:u01', completedStep: false, accuracy: 0.5 }),
  ];

  it('unions baseline and session completions: earliest time, highest accuracy', () => {
    const steps = deriveCompletedSteps(events);
    expect([...steps]).toEqual([
      ['checkpoint:u01', { completedAt: at('2026-09-05'), bestAccuracy: 0 }],
      ['lesson:u01.l1', { completedAt: at('2026-09-05'), bestAccuracy: 0.8 }],
      ['lesson:u01.l2', { completedAt: at('2026-09-05'), bestAccuracy: 0.95 }],
      ['lesson:u02.l1', { completedAt: at('2026-09-07'), bestAccuracy: 0.9 }],
    ]);
  });
  it('gives the same map for any input order', () => {
    expect([...deriveCompletedSteps([...events].reverse())]).toEqual([...deriveCompletedSteps(events)]);
  });
  it('covers replays and incomplete plays in the lesson best', () => {
    expect(deriveLessonBest(events)).toEqual({
      'u01.l1': { bestAccuracy: 0.85, completedAt: at('2026-09-02') },
      'u01.l2': { bestAccuracy: 0.95, completedAt: at('2026-09-06') },
      'u02.l1': { bestAccuracy: 0.9, completedAt: at('2026-09-07') },
      'u02.l2': { bestAccuracy: 0.6, completedAt: at('2026-09-09') },
    });
  });
  it('is empty without events', () => {
    expect(deriveCompletedSteps([]).size).toBe(0);
    expect(deriveLessonBest([])).toEqual({});
    expect(deriveSectionRefreshes([]).size).toBe(0);
  });
  it('lists the finished section refreshes by the step that ends the section, earliest first, in any input order', () => {
    const expected = [
      ['checkpoint:u01', at('2026-09-12')],
      ['lesson:u02.l2', at('2026-09-13')],
    ];
    expect([...deriveSectionRefreshes(events)]).toEqual(expected);
    expect([...deriveSectionRefreshes([...events].reverse())]).toEqual(expected);
    // A plain review (no step id) and a lesson play are not refreshes.
    expect(deriveSectionRefreshes([events[5]!, events[6]!]).size).toBe(0);
  });
});

describe('derivePath', () => {
  const lesson = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
  const steps: PathStep[] = [
    lesson('u01.l1'), lesson('u01.l2'), lesson('u01.l3'), { kind: 'checkpoint', unitId: 'u01' },
    lesson('u02.l1'), lesson('u02.l2'),
  ];
  const done = (n: number): Set<string> => new Set(steps.slice(0, n).map(stepIdOf));

  it('starts at 0 and follows the furthest completed step', () => {
    expect(derivePath(new Set(), steps)).toEqual({ nextIndex: 0, newBefore: [] });
    expect(derivePath(done(3), steps)).toEqual({ nextIndex: 3, newBefore: [] });
  });
  it('finishes when the last step is completed', () => {
    const state = derivePath(done(steps.length), steps);
    expect(state).toEqual({ nextIndex: steps.length, newBefore: [] });
    expect(continueAction({ path: steps, state })).toEqual({ kind: 'finished' });
  });
  it('lists skipped steps behind the frontier as new, without blocking', () => {
    const completed = new Set([stepIdOf(steps[0]!), stepIdOf(steps[1]!), stepIdOf(steps[3]!)]);
    expect(derivePath(completed, steps)).toEqual({ nextIndex: 4, newBefore: [2] });
  });
  it('fits PathState and continueAction', () => {
    const state = derivePath(done(2), steps);
    expect(continueAction({ path: steps, state })).toEqual({ kind: 'lesson', lessonId: 'u01.l3' });
    expect(stepStatus(state, 1)).toBe('done');
    expect(stepStatus(state, 2)).toBe('current');
    expect(stepStatus(state, 3)).toBe('locked');
  });
  it('keeps the learner on the same step when a lesson is inserted before the frontier', () => {
    const before = derivePath(done(4), steps); // learner is on u02.l1
    const updated = [...steps.slice(0, 2), lesson('u01.l2b'), ...steps.slice(2)];
    const after = derivePath(done(4), updated);
    expect(after.newBefore).toEqual([2]);
    expect(updated[after.nextIndex]).toEqual(steps[before.nextIndex]); // same step, shifted by the insertion
    expect(after.nextIndex).toBe(before.nextIndex + 1);
    expect(continueAction({ path: updated, state: after })).toEqual({ kind: 'lesson', lessonId: 'u02.l1' });
  });
  it('makes a lesson appended after the end the next step', () => {
    const grown = [...steps, lesson('u02.l3')];
    expect(derivePath(done(steps.length), grown)).toEqual({ nextIndex: steps.length, newBefore: [] });
  });
  it('ignores step ids it cannot place', () => {
    const completed = new Set([...done(1), 'lesson:u99.l9', 'unittest:u01', 'garbage']);
    expect(derivePath(completed, steps)).toEqual({ nextIndex: 1, newBefore: [] });
  });
});

// ---- XP ----

describe('deriveXpByDay', () => {
  it('sums session XP per local day', () => {
    const xp = deriveXpByDay([
      session('s1', at('2026-09-01', 8), { xp: 10 }),
      session('s2', at('2026-09-01', 20), { xp: 15 }),
      session('s3', at('2026-09-02', 8), { xp: 0 }),
    ]);
    expect(xp).toEqual({ '2026-09-01': 25, '2026-09-02': 0 });
  });
  it('takes the per-day MAX across baselines, not the sum, then adds sessions', () => {
    const xp = deriveXpByDay([
      baseline('b1', at('2026-09-10'), { xpByDay: { '2026-09-01': 30, '2026-09-02': 10 } }),
      baseline('b2', at('2026-09-11'), { xpByDay: { '2026-09-01': 20, '2026-09-03': 5 } }),
      session('s1', at('2026-09-11', 12), { xp: 15, localDay: '2026-09-03' }),
    ]);
    expect(xp).toEqual({ '2026-09-01': 30, '2026-09-02': 10, '2026-09-03': 20 });
  });
  it('is empty without events', () => {
    expect(deriveXpByDay([])).toEqual({});
  });
});

// ---- streak ----

describe('deriveStreak', () => {
  /** The existing rule, folded over the days in order. */
  const folded = (days: readonly string[], start: StreakState = emptyStreak): StreakState =>
    [...new Set(days)].sort().reduce(recordActivity, start);

  it('is empty without days', () => {
    expect(deriveStreak([])).toEqual(emptyStreak);
  });
  it('takes the run that ends on the last day and the longest run', () => {
    const days = ['2026-09-01', '2026-09-02', '2026-09-03', '2026-09-06', '2026-09-07', '2026-09-07'];
    expect(deriveStreak(days)).toEqual({ current: 2, longest: 3, lastDay: '2026-09-07' });
  });
  it('runs across month, year and the Israel DST change', () => {
    expect(deriveStreak(['2026-12-31', '2027-01-01', '2027-01-02']).current).toBe(3);
    expect(deriveStreak(['2027-03-25', '2027-03-26', '2027-03-27', '2027-03-28']).current).toBe(4);
  });
  it('accepts any iterable and skips malformed days', () => {
    expect(deriveStreak(new Set(['2026-09-01', 'yesterday', '2026-09-02']))).toEqual({
      current: 2, longest: 2, lastDay: '2026-09-02',
    });
  });
  it('extends the legacy run when it ended the day before the first synced day', () => {
    const legacy: StreakState = { current: 4, longest: 6, lastDay: '2026-09-10' };
    const days = ['2026-09-11', '2026-09-12'];
    expect(deriveStreak(days, legacy)).toEqual({ current: 6, longest: 6, lastDay: '2026-09-12' });
    expect(deriveStreak(days, legacy)).toEqual(folded(days, legacy));
  });
  it('does not count a day twice when synced days overlap the legacy run', () => {
    const legacy: StreakState = { current: 4, longest: 4, lastDay: '2026-09-10' };
    const days = ['2026-09-09', '2026-09-10', '2026-09-11'];
    expect(deriveStreak(days, legacy)).toEqual({ current: 5, longest: 5, lastDay: '2026-09-11' });
  });
  it('starts a new run after a gap and keeps the legacy longest', () => {
    const legacy: StreakState = { current: 4, longest: 9, lastDay: '2026-09-10' };
    expect(deriveStreak(['2026-09-12'], legacy)).toEqual({ current: 1, longest: 9, lastDay: '2026-09-12' });
    expect(deriveStreak(['2026-09-12'], legacy)).toEqual(folded(['2026-09-12'], legacy));
  });
  it('raises longest above the legacy value when synced days beat it', () => {
    const legacy: StreakState = { current: 2, longest: 3, lastDay: '2026-09-02' };
    const days = ['2026-09-03', '2026-09-04', '2026-09-05', '2026-09-06'];
    expect(deriveStreak(days, legacy)).toEqual({ current: 6, longest: 6, lastDay: '2026-09-06' });
  });
  it('keeps a legacy streak that has no synced days yet', () => {
    const legacy: StreakState = { current: 3, longest: 5, lastDay: '2026-09-10' };
    expect(deriveStreak([], legacy)).toEqual(legacy);
  });

  it('agrees with folding recordActivity over the sorted days (random day sets)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed);
      const days: string[] = [];
      for (let d = 0; d < 60; d++) if (r.chance(r.pick([0.3, 0.6, 0.9]))) days.push(addLocalDays('2026-08-01', d));
      const shuffled = r.shuffle(days);
      expect(deriveStreak(shuffled), `seed ${seed}`).toEqual(folded(days));
    }
  });
  it('agrees with recordActivity when seeded with a legacy streak (random)', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed);
      const current = 1 + r.int(8);
      const lastDay = '2026-08-15';
      const legacy: StreakState = { current, longest: current + r.int(5), lastDay };
      const days: string[] = [];
      for (let d = 0; d < 30; d++) if (r.chance(0.6)) days.push(addLocalDays(lastDay, d)); // day 0 overlaps the legacy run
      expect(deriveStreak(r.shuffle(days), legacy), `seed ${seed}`).toEqual(folded(days, legacy));
    }
  });
});

// ---- prefs ----

describe('mergePrefs', () => {
  it('keeps the base when no event sets a field', () => {
    expect(mergePrefs([session('s1', at('2026-09-01'))], BASE_PREFS)).toEqual(BASE_PREFS);
  });
  it('lets the latest writer win per field', () => {
    const events = [
      prefsEvent('p1', at('2026-09-01', 8), { name: 'Dana', dailyGoalMinutes: 20 }),
      prefsEvent('p2', at('2026-09-02', 8), { dailyGoalMinutes: 5, addressGender: 'f' }),
      prefsEvent('p3', at('2026-09-01', 9), { name: 'Noa', translit: false }),
    ];
    const expected = { ...BASE_PREFS, name: 'Noa', dailyGoalMinutes: 5, addressGender: 'f', translit: false };
    expect(mergePrefs(events, BASE_PREFS)).toEqual(expected);
    expect(mergePrefs([...events].reverse(), BASE_PREFS)).toEqual(expected);
  });
  it('orders by updatedAt, not by when the event was created', () => {
    const events = [
      prefsEvent('p1', at('2026-09-05'), { name: 'Late edit' }, at('2026-09-01')),
      prefsEvent('p2', at('2026-09-02'), { name: 'Early edit' }, at('2026-09-09')),
    ];
    expect(mergePrefs(events, BASE_PREFS).name).toBe('Late edit');
  });
  it('breaks ties on the greatest event id, whatever the order', () => {
    const when = at('2026-09-01');
    const a = prefsEvent('0192-aaa', when, { name: 'A' });
    const b = prefsEvent('0192-bbb', when, { name: 'B' });
    expect(mergePrefs([a, b], BASE_PREFS).name).toBe('B');
    expect(mergePrefs([b, a], BASE_PREFS).name).toBe('B');
  });
  it('treats null as a value and undefined as nothing', () => {
    const events = [
      prefsEvent('p1', at('2026-09-01'), { translit: true }),
      prefsEvent('p2', at('2026-09-02'), { translit: null, name: undefined }),
    ];
    const merged = mergePrefs(events, { ...BASE_PREFS, name: 'Dana' });
    expect(merged.translit).toBeNull();
    expect(merged.name).toBe('Dana');
  });
  it('ignores fields that are not account prefs', () => {
    const evil = prefsEvent('p1', at('2026-09-01'), { speechCheck: false, ['__proto__']: { polluted: true }, volume: 11 } as never);
    const merged = mergePrefs([evil], BASE_PREFS);
    expect(merged).toEqual({ ...BASE_PREFS, speechCheck: false });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

// ---- summary ----

describe('deriveSummary', () => {
  it('summarises XP, today, active days and the streak', () => {
    const events: SyncEvent[] = [
      baseline('b1', at('2026-09-05'), {
        xpByDay: { '2026-09-02': 20, '2026-09-03': 10, '2026-09-04': 0 },
        streak: { current: 2, longest: 7, lastDay: '2026-09-03' },
      }),
      session('s1', at('2026-09-04', 8), { xp: 15 }),
      session('s2', at('2026-09-05', 8), { xp: 10 }),
      session('s3', at('2026-09-05', 18), { xp: 5, sessionKind: 'review' }),
    ];
    const summary = deriveSummary(events, '2026-09-05');
    expect(summary.xpByDay).toEqual({ '2026-09-02': 20, '2026-09-03': 10, '2026-09-04': 15, '2026-09-05': 15 });
    expect(summary.totalXp).toBe(60);
    expect(summary.todayXp).toBe(15);
    expect(summary.activeDays).toEqual(['2026-09-02', '2026-09-03', '2026-09-04', '2026-09-05']);
    expect(summary.streak).toEqual({ current: 4, longest: 7, lastDay: '2026-09-05' });
  });
  it('reports zero for a day without activity', () => {
    const summary = deriveSummary([session('s1', at('2026-09-01'))], '2026-09-09');
    expect(summary.todayXp).toBe(0);
    expect(summary.streak).toEqual({ current: 1, longest: 1, lastDay: '2026-09-01' });
  });
  it('is empty for an empty log', () => {
    expect(deriveSummary([], '2026-09-01')).toEqual({
      totalXp: 0, todayXp: 0, xpByDay: {}, streak: emptyStreak, activeDays: [],
    });
  });
  it('seeds the streak from the baseline that ended last, whatever the order', () => {
    const b1 = baseline('b1', at('2026-09-05'), { streak: { current: 3, longest: 3, lastDay: '2026-09-01' } });
    const b2 = baseline('b2', at('2026-09-06'), { streak: { current: 5, longest: 8, lastDay: '2026-09-04' } });
    const s = session('s1', at('2026-09-05'), { xp: 10 });
    const forward = deriveSummary([b1, b2, s], '2026-09-05').streak;
    expect(forward).toEqual({ current: 6, longest: 8, lastDay: '2026-09-05' });
    expect(deriveSummary([s, b2, b1], '2026-09-05').streak).toEqual(forward);
  });
});

// ---- property tests: two devices, any split, any order ----

const ITEMS = [
  'w.marhaba', 'w.shukran', 'w.ahlan', 'c.kif_halak', 'c.ma_biddi', 'f.ana_min_X',
  'w.ya', 'w.inta', 'w.shway', 'w.shi', 'c.min_fadlak', 'g.verb_present',
] as const;
const GRADES = ['again', 'hard', 'good', 'easy'] as const;
const STEPS: PathStep[] = ['u01', 'u02', 'u03'].flatMap((unitId): PathStep[] => [
  ...[1, 2, 3, 4].map((n): PathStep => ({ kind: 'lesson', lessonId: `${unitId}.l${n}` })),
  { kind: 'checkpoint', unitId },
]);
const DAY0 = '2026-09-01';
// After LEGACY_HARD_BEFORE, so a plain `hard` replays as it was graded (a legacy one has its own test).
const DAY0_MS = Date.UTC(2026, 11, 1);
const DAY_MS = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString();

/** A random but realistic log: sessions over ~5 weeks (streaks and gaps), 0-2 baselines, 0-6 prefs events. */
function genEvents(seed: number): SyncEvent[] {
  const r = rng(seed);
  const events: SyncEvent[] = [];
  let n = 0;
  const id = (): string => `${r.int(0xffffffff).toString(16).padStart(8, '0')}-${String(n++).padStart(3, '0')}`;

  let cursor = 0;
  for (let d = 0; d < 36; d++) {
    if (!r.chance(0.65)) continue;
    for (let k = 0, count = 1 + r.int(2); k < count; k++) {
      let step: PathStep | undefined;
      let completedStep = false;
      let sessionKind: SessionEvent['sessionKind'] = r.pick(['review', 'warmup'] as const);
      if (r.chance(0.7)) {
        if (cursor < STEPS.length && r.chance(0.7)) {
          step = STEPS[cursor++];
          completedStep = true;
        } else if (cursor > 0) {
          step = STEPS[r.int(cursor)];
          completedStep = r.chance(0.5);
        }
        if (step) sessionKind = step.kind === 'lesson' ? 'lesson' : 'checkpoint';
      }
      let t = DAY0_MS + d * DAY_MS + r.int(80_000) * 1000;
      const reviews: ReviewEntry[] = [];
      for (let j = 0, m = 3 + r.int(6); j < m; j++) {
        if (!r.chance(0.15)) t += 1000 * (1 + r.int(20)); // else: the same instant as the previous answer
        reviews.push({
          itemId: r.pick(ITEMS),
          grade: r.pick(GRADES),
          at: iso(t),
          ...(r.chance(0.6) ? { latencyMs: 400 + r.int(9000) } : {}),
        });
      }
      events.push({
        id: id(), type: 'session', createdAt: iso(t), sessionKind,
        ...(step ? { stepId: stepIdOf(step) } : {}),
        completedStep, localDay: addLocalDays(DAY0, d), xp: 5 + r.int(11),
        accuracy: r.pick([0.6, 0.75, 0.9, 1]), reviews,
      });
    }
  }

  if (r.chance(0.5)) {
    for (let b = 0, count = 1 + r.int(2); b < count; b++) {
      const createdMs = DAY0_MS + (8 + r.int(20)) * DAY_MS + r.int(80_000) * 1000;
      const cards: Record<string, CardJson> = {};
      for (const itemId of ITEMS) {
        if (!r.chance(0.5)) continue;
        const start = createdMs - 6 * DAY_MS;
        let card = newCard(new Date(start));
        for (let k = 1, m = r.int(4); k <= m; k++) card = review(card, r.pick(GRADES), new Date(start + k * DAY_MS));
        cards[itemId] = card;
      }
      const completed = STEPS.slice(0, r.int(8));
      const lessonBest: NonNullable<BaselineEvent['lessonBest']> = {};
      for (const s of completed) {
        if (s.kind === 'lesson' && r.chance(0.5)) {
          lessonBest[s.lessonId] = { bestAccuracy: r.pick([0.7, 0.85, 1]), completedAt: iso(createdMs - DAY_MS) };
        }
      }
      const xpByDay: Record<string, number> = {};
      for (let k = 0; k < 3; k++) xpByDay[addLocalDays('2026-08-20', r.int(14))] = r.pick([10, 15, 20]);
      const current = 1 + r.int(5);
      events.push({
        id: id(), type: 'baseline', createdAt: iso(createdMs), cards,
        completedSteps: completed.map(stepIdOf), xpByDay, lessonBest,
        ...(r.chance(0.5)
          ? { streak: { current, longest: current + r.int(4), lastDay: addLocalDays('2026-08-20', r.int(12)) } }
          : {}),
      });
    }
  }

  for (let p = 0, count = r.int(7); p < count; p++) {
    const values: Partial<AccountPrefs> = {};
    if (r.chance(0.4)) values.name = r.pick(['Dana', 'Noa', 'Omer'] as const);
    if (r.chance(0.3)) values.addressGender = r.pick(['m', 'f'] as const);
    if (r.chance(0.3)) values.includeSection0 = r.chance(0.5);
    if (r.chance(0.3)) values.dailyGoalMinutes = r.pick([5, 10, 15, 20, 30, 45, 60] as const);
    if (r.chance(0.3)) values.translit = r.pick([true, false, null] as const);
    if (r.chance(0.3)) values.speechCheck = r.chance(0.5);
    if (r.chance(0.2)) values.challenge = r.pick(['adaptive', 'gentle'] as const);
    const updatedAt = iso(DAY0_MS + r.int(6) * 3_600_000); // few distinct times, so ties happen
    events.push({ id: id(), type: 'prefs', createdAt: iso(DAY0_MS + r.int(40) * DAY_MS), updatedAt, values });
  }
  return events;
}

/** Everything the derivations produce, in one comparable value (Maps as entry arrays to also pin their order). */
function snapshot(events: readonly SyncEvent[]) {
  const steps = deriveCompletedSteps(events);
  return {
    cards: deriveCards(events),
    steps: [...steps],
    lessonBest: deriveLessonBest(events),
    xp: deriveXpByDay(events),
    streak: deriveStreak(events.flatMap((e) => (e.type === 'session' ? [e.localDay] : []))),
    summary: deriveSummary(events, '2026-10-05'),
    prefs: mergePrefs(events, BASE_PREFS),
    path: derivePath(new Set(steps.keys()), STEPS),
  };
}

// Compute-bound (about 15 s alone, more while every file runs in parallel): a generous timeout keeps it from failing on a busy machine.
describe('convergence of two devices (property tests, 200 random event logs)', { timeout: 120_000 }, () => {
  it('merging in either order, or twice, gives identical derived state', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const all = deepFreeze(genEvents(seed));
      const r = rng(seed * 7919);
      const a: SyncEvent[] = [];
      const b: SyncEvent[] = [];
      for (const e of all) {
        const p = r.next();
        if (p < 0.4) a.push(e);
        else if (p < 0.8) b.push(e);
        else {
          a.push(e); // seen by both devices
          b.push(e);
        }
      }
      const deviceA = r.shuffle(a);
      const deviceB = r.shuffle(b);
      const ab = mergeEvents(deviceA, deviceB);
      const ba = mergeEvents(deviceB, deviceA);
      const tag = `seed ${seed}`;

      expect(ab.length, tag).toBe(all.length);
      expect(ba, tag).toEqual(ab);
      expect(mergeEvents(ab, deviceA), tag).toEqual(ab);
      expect(mergeEvents(ab, ab), tag).toEqual(ab);
      expect(mergeEvents(ab, []), tag).toEqual(ab);

      const expected = snapshot(all);
      expect(snapshot(ab), tag).toEqual(expected);
      expect(snapshot(ba), tag).toEqual(expected);
      // The derivations do not even need the merge: raw concatenation (repeats and all) gives the same state.
      expect(snapshot([...deviceB, ...deviceA]), tag).toEqual(expected);
    }
  });

  it('merging three devices is associative', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed * 104729);
      const parts: SyncEvent[][] = [[], [], []];
      for (const e of genEvents(seed)) {
        const home = r.int(3);
        parts[home]!.push(e);
        if (r.chance(0.2)) parts[(home + 1) % 3]!.push(e);
      }
      const [x, y, z] = parts as [SyncEvent[], SyncEvent[], SyncEvent[]];
      expect(mergeEvents(mergeEvents(x, y), z), `seed ${seed}`).toEqual(mergeEvents(x, mergeEvents(y, z)));
    }
  });

  it('replaying only the items touched by new events matches a full replay', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const r = rng(seed * 31);
      const events = genEvents(seed);
      const full = deriveCards(events);
      const touched = new Set(ITEMS.filter(() => r.chance(0.4)));
      const partial = deriveCards(events, { itemIds: touched });
      expect(partial, `seed ${seed}`).toEqual(Object.fromEntries(Object.entries(full).filter(([id]) => touched.has(id as never))));
    }
  });

  it('replay does not depend on the order of the reviews (heavy ties)', () => {
    const instants = [at('2026-09-01', 9), at('2026-09-01', 9, 0, 1), at('2026-09-02', 9)];
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed);
      const reviews = Array.from({ length: 2 + r.int(7) }, () =>
        rev('w.marhaba', r.pick(GRADES), r.pick(instants), r.chance(0.5) ? 300 + r.int(3) * 100 : undefined),
      );
      const expected = replayCard({ reviews });
      for (let k = 0; k < 4; k++) expect(replayCard({ reviews: r.shuffle(reviews) }), `seed ${seed}`).toEqual(expected);
    }
  });

  it('a baseline plus later reviews equals the same reviews applied to the baseline card', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed * 13);
      const baselineMs = DAY0_MS + 10 * DAY_MS;
      let card = newCard(new Date(DAY0_MS));
      for (let k = 1, m = r.int(4); k <= m; k++) card = review(card, r.pick(GRADES), new Date(DAY0_MS + k * DAY_MS));

      // Strictly increasing times after the baseline, plus stale ones before it that must be ignored.
      const later: ReviewEntry[] = [];
      for (let k = 0, t = baselineMs, m = 1 + r.int(10); k < m; k++) {
        t += 3_600_000 * (1 + r.int(48));
        later.push(rev('c.kif_halak', r.pick(GRADES), iso(t), r.chance(0.5) ? 500 + r.int(5000) : undefined));
      }
      const stale = [rev('c.kif_halak', 'again', iso(baselineMs - DAY_MS)), rev('c.kif_halak', 'good', iso(baselineMs))];
      const expected = fold(card, later);
      const b = baseline('b1', iso(baselineMs), { cards: { 'c.kif_halak': card } });

      const dated = [...stale, ...later].map((e) => ({ ...e, day: e.at.slice(0, 10) }));
      expect(replayCard({ baseline: { card, at: b.createdAt }, reviews: r.shuffle(dated) }), `seed ${seed}`).toEqual(expected);
      const events = [b, ...later.map((entry, i) => session(`s${i}`, entry.at, { reviews: [entry] })), session('stale', stale[0]!.at, { reviews: stale })];
      expect(deriveCards(r.shuffle(events))['c.kif_halak'], `seed ${seed}`).toEqual(expected);
    }
  });
});

describe('deriveCards with per-item scheduling', () => {
  it('replays each item with its own review function', () => {
    const at = '2026-10-05T10:00:00.000Z';
    const session: SessionEvent = {
      id: '0192a000-0000-7000-8000-000000000001', type: 'session', createdAt: at, sessionKind: 'lesson',
      stepId: 'lesson:u01.l1', completedStep: true, localDay: '2026-10-05', xp: 10, accuracy: 1,
      reviews: [{ itemId: 'w.a', grade: 'good', at }, { itemId: 'w.b', grade: 'good', at }],
    };
    const tiered = deriveCards([session], { reviewForItem: (id) => reviewFor(id === 'w.a' ? 1 : 5) });
    expect(tiered['w.a']).toEqual(review(newCard(new Date(at)), 'good', new Date(at), { importance: 1 }));
    expect(tiered['w.b']).toEqual(review(newCard(new Date(at)), 'good', new Date(at), { importance: 5 }));
  });
});

describe('deriveIntroduced (ADR 0019 §4)', () => {
  const day = '2026-05-01';
  it('collects the new items of played lessons and of reviews that re-introduced them, and baseline cards', () => {
    const events: SyncEvent[] = [
      baseline('b', at(day, 7), { cards: { 'w.old': newCard(new Date(at(day, 7))) } }),
      session('l1', at(day, 9), { completedStep: true, newItems: ['w.a', 'w.b'] }),
      session('r1', at(day, 10), { sessionKind: 'review', xp: 4, newItems: ['w.c'] }),
    ];
    expect([...deriveIntroduced(events)].sort()).toEqual(['w.a', 'w.b', 'w.c', 'w.old']);
  });
  it('leaves out the lessons a test-out completed (zero XP): their intro cards were never shown', () => {
    const skipped = session('t1', at(day, 11), { completedStep: true, xp: 0, newItems: ['w.skipped'] });
    expect(isTestOutCompletion(skipped)).toBe(true);
    expect(isTestOutCompletion(session('l2', at(day, 12), { completedStep: true, xp: 2, newItems: ['w.x'] }))).toBe(false);
    expect(deriveIntroduced([skipped, session('u', at(day, 11), { sessionKind: 'unittest', xp: 15, newItems: [] })]).has('w.skipped')).toBe(false);
  });
});

describe('a plain hard from before decision D10 keeps the difficulty in a replay (bug hunt 2026-11-29)', () => {
  const day = (d: string) => at(d);
  const plain = (reviews: ReviewEntry[]) => replayCard({ reviews: reviews.map((r) => ({ ...r, day: r.at.slice(0, 10) })) });
  const asLegacy = (reviews: ReviewEntry[], legacy: (r: ReviewEntry) => boolean) =>
    replayCard({ reviews: reviews.map((r) => ({ ...r, day: r.at.slice(0, 10), ...(legacy(r) ? { legacyHard: true as const } : {}) })) });
  const old = [rev('w.laa', 'good', day('2026-10-01')), rev('w.laa', 'hard', day('2026-10-04')), rev('w.laa', 'hard', day('2026-10-09'))];

  it('before LEGACY_HARD_BEFORE: the hard keeps the difficulty', () => {
    const events = old.map((r, i) => session(`s${i}`, r.at, { reviews: [r] }));
    const card = deriveCards(events)['w.laa']!;
    expect(card).toEqual(asLegacy(old, (r) => r.grade === 'hard'));
    expect(card.difficulty).toBe(plain(old.slice(0, 1))!.difficulty);
    // ... but the hards still moved the schedule, as they did live.
    expect(card.reps).toBe(plain(old)!.reps);
    expect(card.stability).not.toBe(plain(old.slice(0, 1))!.stability);
  });

  it('from the log’s first recognitionOnly entry on, a plain hard is an effortful answer again', () => {
    const marker = { ...rev('w.other', 'hard', day('2026-10-06')), recognitionOnly: true as const };
    const events = [...old.map((r, i) => session(`s${i}`, r.at, { reviews: [r] })), session('m', marker.at, { reviews: [marker] })];
    expect(deriveCards(events)['w.laa']).toEqual(asLegacy(old, (r) => r.grade === 'hard' && r.at < marker.at));
  });

  it('after LEGACY_HARD_BEFORE nothing changes', () => {
    const late = [rev('w.laa', 'good', day('2026-11-20')), rev('w.laa', 'hard', day('2026-11-24'))];
    expect(deriveCards(late.map((r, i) => session(`s${i}`, r.at, { reviews: [r] })))['w.laa']).toEqual(plain(late));
  });
});

describe('a merged item counts for its target (MERGED_ITEMS, bug hunt 2026-11-29)', () => {
  const day = (d: string) => at(d);
  const plain = (reviews: ReviewEntry[]) => replayCard({ reviews: reviews.map((r) => ({ ...r, day: r.at.slice(0, 10) })) });

  it('replays the old id’s reviews and baseline as the target, and drops the old id', () => {
    expect(MERGED_ITEMS['w.daght']).toBe('w.daghet');
    const reviews = [rev('w.daghet', 'good', day('2026-11-20')), rev('w.daght', 'good', day('2026-11-24')), rev('w.daghet', 'again', day('2026-11-28'))];
    const cards = deriveCards(reviews.map((r, i) => session(`s${i}`, r.at, { reviews: [r] })));
    expect(Object.keys(cards)).toEqual(['w.daghet']);
    expect(cards['w.daghet']).toEqual(plain(reviews.map((r) => ({ ...r, itemId: 'w.daghet' }))));
    const fromBaseline = deriveCards([baseline('b', day('2026-11-01'), { cards: { 'w.daght': newCard(new Date(day('2026-10-01'))) } })]);
    expect(Object.keys(fromBaseline)).toEqual(['w.daghet']);
  });

  it('one answer that graded both ids in a session moves the card once', () => {
    const both = session('s', day('2026-11-24'), { reviews: [rev('w.daghet', 'good', day('2026-11-24')), rev('w.daght', 'good', day('2026-11-24'))] });
    expect(deriveCards([both])['w.daghet']).toEqual(plain([rev('w.daghet', 'good', day('2026-11-24'))]));
  });

  it('itemIds may name either id', () => {
    const events = [session('s', day('2026-11-24'), { reviews: [rev('w.daght', 'good', day('2026-11-24'))] })];
    expect(Object.keys(deriveCards(events, { itemIds: new Set(['w.daght']) }))).toEqual(['w.daghet']);
    expect(Object.keys(deriveCards(events, { itemIds: new Set(['w.daghet']) }))).toEqual(['w.daghet']);
    expect(mergedItemId('w.ya')).toBe('w.ya');
  });
});
