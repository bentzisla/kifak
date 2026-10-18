import { describe, expect, it } from 'vitest';

import { isMastered, newCard, retrievability, review, type CardJson } from '../srs';
import {
  SPOKEN_KEEP_DAYS,
  addSpokenAnswers,
  canDoOfCompletedUnits,
  completedUnitIds,
  knownItems,
  spokenInLastDays,
} from './measures';
import type { PathStep } from './path';
import { CORE_AT_RISK_R } from './report';

const DAY = 86_400_000;
const T0 = new Date('2026-01-01T09:00:00Z').getTime();
const at = (day: number): Date => new Date(T0 + day * DAY);

/** First exposure at day 0, then a `good` review at each of `days`. */
function cardAfter(days: readonly number[]): CardJson {
  let card = review(newCard(at(0)), 'good', at(0), { importance: 1 });
  for (const d of days) card = review(card, 'good', at(d), { importance: 1 });
  return card;
}

describe('knownItems (ADR 0016 §2)', () => {
  it('is all zeros without cards', () => {
    expect(knownItems({}, at(0))).toEqual({ learned: 0, solid: 0, fading: 0 });
  });

  it('counts learned items, the mastered ones as solid and the ones below R 0.8 as fading', () => {
    const mastered = cardAfter([1, 4, 12]); // mastered at day 12 (mastery.test.ts)
    const fresh = cardAfter([]); // learned today: neither solid nor fading
    const old = cardAfter([]); // the same card, seen 30 days later: fading
    const now = at(12);
    expect(isMastered(mastered, now)).toBe(true);
    expect(retrievability(old, at(30))).toBeLessThan(CORE_AT_RISK_R);
    expect(knownItems({ 'w.a': mastered, 'w.b': cardAfter([10]) }, now)).toEqual({ learned: 2, solid: 1, fading: 0 });
    expect(knownItems({ 'w.b': fresh }, at(0))).toEqual({ learned: 1, solid: 0, fading: 0 });
    expect(knownItems({ 'w.c': old }, at(30))).toEqual({ learned: 1, solid: 0, fading: 1 });
  });

  it('counts only the items `counts` accepts', () => {
    const cards = { 'w.a': cardAfter([]), 'c.b': cardAfter([]), 'g.c': cardAfter([]) };
    expect(knownItems(cards, at(0), (id) => !id.startsWith('g.')).learned).toBe(2);
  });
});

describe('spokenInLastDays', () => {
  it('sums today and the six days before it', () => {
    const byDay = { '2026-10-11': 9, '2026-10-12': 2, '2026-10-15': 3, '2026-10-18': 4, '2026-10-19': 50 };
    expect(spokenInLastDays(byDay, '2026-10-18')).toBe(9);
    expect(spokenInLastDays(byDay, '2026-10-18', 1)).toBe(4);
    expect(spokenInLastDays({}, '2026-10-18')).toBe(0);
  });
});

describe('addSpokenAnswers', () => {
  it('adds to the day and drops days older than the window', () => {
    const before = { '2026-01-01': 5, '2026-10-17': 2 };
    expect(addSpokenAnswers(before, '2026-10-18', 3)).toEqual({ '2026-10-17': 2, '2026-10-18': 3 });
    expect(addSpokenAnswers({ '2026-10-18': 1 }, '2026-10-18', 2)).toEqual({ '2026-10-18': 3 });
    expect(SPOKEN_KEEP_DAYS).toBeGreaterThanOrEqual(7);
  });

  it('adds nothing for zero or a bad count', () => {
    expect(addSpokenAnswers({ '2026-10-18': 1 }, '2026-10-18', 0)).toEqual({ '2026-10-18': 1 });
    expect(addSpokenAnswers({}, '2026-10-18', 1.5)).toEqual({});
    expect(addSpokenAnswers({}, '2026-10-18', -2)).toEqual({});
  });
});

const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u01.l1' },
  { kind: 'lesson', lessonId: 'u01.l2' },
  { kind: 'checkpoint', unitId: 'u01' },
  { kind: 'lesson', lessonId: 'u02.l1' },
  { kind: 'checkpoint', unitId: 'u02' },
  { kind: 'lesson', lessonId: 'u03.l1' },
];

describe('completedUnitIds', () => {
  it('lists the units whose every step is behind the frontier, in path order', () => {
    expect(completedUnitIds(steps, 0)).toEqual([]);
    expect(completedUnitIds(steps, 2)).toEqual([]); // the checkpoint of u01 is still ahead
    expect(completedUnitIds(steps, 3)).toEqual(['u01']);
    expect(completedUnitIds(steps, 6)).toEqual(['u01', 'u02', 'u03']);
  });
});

describe('canDoOfCompletedUnits', () => {
  const units = [
    { id: 'u01', titleHe: 'שלום', canDoHe: ['לברך'] },
    { id: 'u02', titleHe: 'מי אני', canDoHe: [] },
    { id: 'u03', titleHe: 'מספרים', canDoHe: ['לספור', 'לשאול כמה'] },
  ];

  it('gives the can-do lines of completed units, latest first, skipping units without lines', () => {
    expect(canDoOfCompletedUnits(units, steps, 6)).toEqual([
      { unitId: 'u03', titleHe: 'מספרים', canDo: ['לספור', 'לשאול כמה'] },
      { unitId: 'u01', titleHe: 'שלום', canDo: ['לברך'] },
    ]);
    expect(canDoOfCompletedUnits(units, steps, 2)).toEqual([]);
  });
});
