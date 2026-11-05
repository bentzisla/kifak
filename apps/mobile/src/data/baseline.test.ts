import { derivePath, deriveCards, deriveCompletedSteps, deriveLessonBest, deriveSummary, newCard, review, stepIdOf, type BaselineEvent, type CardJson, type PathStep } from '@app/core';
import { SyncEvent, StepId } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { baselineFromLegacy, hasLegacyData, type LegacySnapshot } from './baseline';
import { buildPath } from './content';

const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u01.l1' },
  { kind: 'lesson', lessonId: 'u01.l2' },
  { kind: 'checkpoint', unitId: 'u01' },
  { kind: 'lesson', lessonId: 'u02.l1' },
  { kind: 'lesson', lessonId: 'u02.l2' },
];

const card = (grade: 'good' | 'again', at: string): CardJson => review(newCard(new Date(at)), grade, new Date(at));

function legacy(over: Partial<LegacySnapshot> = {}): LegacySnapshot {
  return {
    cards: { 'w.salam': card('good', '2026-09-20T08:00:00.000Z'), 'c.kif_halak': card('again', '2026-09-25T08:00:00.000Z') },
    xpByDay: { '2026-10-03': 10, '2026-10-04': 25 },
    lessonProgress: [
      { lessonId: 'u01.l1', bestAccuracy: 0.9, completedAt: '2026-10-03T10:00:00.000Z' },
      { lessonId: 'u01.l2', bestAccuracy: 1, completedAt: '2026-10-04T10:00:00.000Z' },
    ],
    streak: { current: 2, longest: 5, lastDay: '2026-10-04' },
    nextIndex: 3,
    ...over,
  };
}

const asEvent = (fields: ReturnType<typeof baselineFromLegacy>['fields']): BaselineEvent => ({
  id: '0199c3a0-0000-7000-8000-000000000001',
  type: 'baseline',
  createdAt: '2026-10-05T07:00:00.000Z',
  ...fields,
});

describe('baselineFromLegacy', () => {
  it('copies every card of item_state', () => {
    const s = legacy();
    const { fields, dropped } = baselineFromLegacy(s, steps);

    expect(fields.cards).toEqual(s.cards);
    expect(dropped).toEqual([]);
  });

  it('marks the steps before path.nextIndex as completed, by step id', () => {
    expect(baselineFromLegacy(legacy({ nextIndex: 3 }), steps).fields.completedSteps).toEqual(['lesson:u01.l1', 'lesson:u01.l2', 'checkpoint:u01']);
    expect(baselineFromLegacy(legacy({ nextIndex: 1 }), steps).fields.completedSteps).toEqual(['lesson:u01.l1']);
    expect(baselineFromLegacy(legacy({ nextIndex: 0 }), steps).fields.completedSteps).toEqual([]);
  });

  it('keeps nextIndex inside the path: past the end means everything, below zero or garbage means nothing', () => {
    expect(baselineFromLegacy(legacy({ nextIndex: 99 }), steps).fields.completedSteps).toEqual(steps.map(stepIdOf));
    expect(baselineFromLegacy(legacy({ nextIndex: -4 }), steps).fields.completedSteps).toEqual([]);
    expect(baselineFromLegacy(legacy({ nextIndex: Number.NaN }), steps).fields.completedSteps).toEqual([]);
    expect(baselineFromLegacy(legacy({ nextIndex: 2.9 }), steps).fields.completedSteps).toEqual(['lesson:u01.l1', 'lesson:u01.l2']);
    expect(baselineFromLegacy(legacy({ nextIndex: 3 }), []).fields.completedSteps).toEqual([]);
  });

  it('copies XP per day, lesson bests and the streak', () => {
    const { fields } = baselineFromLegacy(legacy(), steps);

    expect(fields.xpByDay).toEqual({ '2026-10-03': 10, '2026-10-04': 25 });
    expect(fields.lessonBest).toEqual({
      'u01.l1': { bestAccuracy: 0.9, completedAt: '2026-10-03T10:00:00.000Z' },
      'u01.l2': { bestAccuracy: 1, completedAt: '2026-10-04T10:00:00.000Z' },
    });
    expect(fields.streak).toEqual({ current: 2, longest: 5, lastDay: '2026-10-04' });
  });

  it('maps a bare install-with-a-path (no cards, no xp, no lessons) and an empty streak', () => {
    const { fields } = baselineFromLegacy(
      legacy({ cards: {}, xpByDay: {}, lessonProgress: [], streak: { current: 0, longest: 0, lastDay: null }, nextIndex: 2 }),
      steps,
    );

    expect(fields).toEqual({
      cards: {},
      completedSteps: ['lesson:u01.l1', 'lesson:u01.l2'],
      xpByDay: {},
      lessonBest: {},
      streak: { current: 0, longest: 0, lastDay: null },
    });
  });

  it('produces an event the sync protocol accepts', () => {
    const event = asEvent(baselineFromLegacy(legacy(), steps).fields);
    expect(SyncEvent.safeParse(event).success).toBe(true);
  });

  it('is consistent with what the core derivations read back from the event', () => {
    const event = asEvent(baselineFromLegacy(legacy(), steps).fields);

    expect(deriveCards([event])).toEqual(legacy().cards);
    expect([...deriveCompletedSteps([event])]).toEqual([
      ['checkpoint:u01', { completedAt: event.createdAt, bestAccuracy: 0 }],
      ['lesson:u01.l1', { completedAt: event.createdAt, bestAccuracy: 0.9 }],
      ['lesson:u01.l2', { completedAt: event.createdAt, bestAccuracy: 1 }],
    ]);
    expect(deriveLessonBest([event])).toEqual(event.lessonBest);
    expect(derivePath(new Set(event.completedSteps), steps).nextIndex).toBe(3);
    expect(deriveSummary([event], '2026-10-05')).toMatchObject({ totalXp: 35, xpByDay: event.xpByDay, streak: { current: 2, longest: 5, lastDay: '2026-10-04' } });
  });

  it('turns every legacy nextIndex of the real course into the same nextIndex through step ids (BUG-09 round trip)', () => {
    const real = buildPath(false);
    expect(real.length).toBeGreaterThan(50);
    for (let nextIndex = 0; nextIndex <= real.length; nextIndex++) {
      const { fields } = baselineFromLegacy(legacy({ cards: {}, nextIndex }), real);
      expect(derivePath(new Set(fields.completedSteps), real).nextIndex).toBe(nextIndex);
    }
  });

  describe('values the server would reject are left out, and reported, so the rest still syncs', () => {
    it('drops a malformed card', () => {
      const broken = { due: 'not a date', stability: 1 } as unknown as CardJson;
      const { fields, dropped } = baselineFromLegacy(legacy({ cards: { 'w.ok': card('good', '2026-09-20T08:00:00.000Z'), 'w.broken': broken } }), steps);

      expect(Object.keys(fields.cards)).toEqual(['w.ok']);
      expect(dropped).toEqual(['card:w.broken']);
      expect(SyncEvent.safeParse(asEvent(fields)).success).toBe(true);
    });

    it('drops a card whose item id is empty or longer than the protocol allows', () => {
      const ok = card('good', '2026-09-20T08:00:00.000Z');
      const { fields, dropped } = baselineFromLegacy(legacy({ cards: { '': ok, ['w.' + 'x'.repeat(100)]: ok, 'w.fine': ok } }), steps);

      expect(Object.keys(fields.cards)).toEqual(['w.fine']);
      expect(dropped).toHaveLength(2);
    });

    it('drops an XP day that is not a real date and truncates a fractional amount and zeroes a negative one', () => {
      const { fields, dropped } = baselineFromLegacy(legacy({ xpByDay: { '2026-10-03': 10.4, '2026-02-30': 5, '': 1, '2026-10-04': -3 } }), steps);

      expect(fields.xpByDay).toEqual({ '2026-10-03': 10, '2026-10-04': 0 });
      expect(dropped).toEqual(['xp:2026-02-30', 'xp:']);
      expect(SyncEvent.safeParse(asEvent(fields)).success).toBe(true);
    });

    it('drops a lesson with an unusable time or id, and clamps its accuracy', () => {
      const { fields, dropped } = baselineFromLegacy(
        legacy({
          lessonProgress: [
            { lessonId: 'u01.l1', bestAccuracy: 3, completedAt: '2026-10-03T10:00:00+02:00' },
            { lessonId: 'u01.l2', bestAccuracy: 1, completedAt: 'yesterday' },
            { lessonId: '', bestAccuracy: 1, completedAt: '2026-10-03T10:00:00.000Z' },
            { lessonId: 'l'.repeat(65), bestAccuracy: 1, completedAt: '2026-10-03T10:00:00.000Z' },
          ],
        }),
        steps,
      );

      expect(fields.lessonBest).toEqual({ 'u01.l1': { bestAccuracy: 1, completedAt: '2026-10-03T08:00:00.000Z' } });
      expect(dropped).toEqual(['lesson:u01.l2', 'lesson:', `lesson:${'l'.repeat(65)}`]);
      expect(SyncEvent.safeParse(asEvent(fields)).success).toBe(true);
    });

    it('repairs a streak with a bad day or fractions', () => {
      const { fields } = baselineFromLegacy(legacy({ streak: { current: 2.7, longest: -1, lastDay: '2026-99-99' } }), steps);
      expect(fields.streak).toEqual({ current: 2, longest: 0, lastDay: null });
    });
  });
});

describe('hasLegacyData', () => {
  const empty = legacy({ cards: {}, xpByDay: {}, lessonProgress: [], nextIndex: 0, streak: { current: 0, longest: 0, lastDay: null } });

  it('is false for a fresh install', () => {
    expect(hasLegacyData(empty)).toBe(false);
  });

  it.each<[string, Partial<LegacySnapshot>]>([
    ['item_state rows', { cards: { 'w.salam': card('good', '2026-09-20T08:00:00.000Z') } }],
    ['xp_log rows', { xpByDay: { '2026-10-03': 10 } }],
    ['lesson_progress rows', { lessonProgress: [{ lessonId: 'u01.l1', bestAccuracy: 1, completedAt: '2026-10-03T10:00:00.000Z' }] }],
    ['a path position beyond 0', { nextIndex: 1 }],
  ])('is true with %s alone', (_name, over) => {
    expect(hasLegacyData({ ...empty, ...over })).toBe(true);
  });

  it('does not count an empty streak row on its own', () => {
    expect(hasLegacyData({ ...empty, streak: { current: 0, longest: 0, lastDay: null } })).toBe(false);
  });
});

describe('the real course path', () => {
  const real = buildPath(false);

  it('has unique step ids that the sync protocol accepts, so no completed step can be rejected', () => {
    const ids = real.map(stepIdOf);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(StepId.safeParse(id).success, id).toBe(true);
  });
});
