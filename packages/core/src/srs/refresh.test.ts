import { describe, expect, it } from 'vitest';
import { REFRESH_AFTER_DAYS, REFRESH_AFTER_LESSONS, newCard, review, unusedItems, type Importance, type ItemState } from './index';

const t0 = new Date('2026-05-01T08:00:00Z');
const at = (minutes: number): Date => new Date(t0.getTime() + minutes * 60_000);
const learnedAt = (itemId: string, when: Date): ItemState => ({ itemId, card: review(newCard(when), 'good', when) });
const tier3 = (): Importance => 3;

describe('unusedItems (ADR 0009 §3)', () => {
  it('an item is unused once 20 lessons were completed after its last review, even on the same day', () => {
    const states = [learnedAt('w.old', at(0)), learnedAt('w.recent', at(100))];
    // one lesson every 5 minutes: 19 after w.old at minute 95, the 20th at minute 100
    const lessons = (n: number) => Array.from({ length: n }, (_, i) => at(5 * (i + 1)).toISOString());
    const pick = (n: number) => unusedItems(states, at(101), { lessonCompletedAt: lessons(n), importanceOf: tier3 }).map((s) => s.itemId);
    expect(pick(REFRESH_AFTER_LESSONS - 1)).toEqual([]);
    expect(pick(REFRESH_AFTER_LESSONS)).toEqual(['w.old']);
  });

  it('an item is unused after 14 days with no lessons at all, and a never-reviewed card is unused', () => {
    const states: ItemState[] = [learnedAt('w.a', t0), { itemId: 'w.new', card: newCard(t0) }];
    const day = (n: number) => new Date(t0.getTime() + n * 86_400_000);
    const pick = (n: number) => unusedItems(states, day(n), { lessonCompletedAt: [], importanceOf: tier3 }).map((s) => s.itemId);
    expect(pick(REFRESH_AFTER_DAYS - 1)).toEqual(['w.new']);
    expect(pick(REFRESH_AFTER_DAYS).sort()).toEqual(['w.a', 'w.new']);
  });

  it('ranks everyday words before rare ones', () => {
    const states = [learnedAt('w.rare', t0), learnedAt('w.core', t0)];
    const importanceOf = (id: string): Importance => (id === 'w.core' ? 1 : 5);
    const day20 = new Date(t0.getTime() + 20 * 86_400_000);
    expect(unusedItems(states, day20, { lessonCompletedAt: [], importanceOf }).map((s) => s.itemId)).toEqual(['w.core', 'w.rare']);
  });
});
