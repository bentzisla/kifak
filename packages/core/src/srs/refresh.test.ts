import { describe, expect, it } from 'vitest';
import { MAX_UNSEEN_DAYS, REFRESH_AFTER_DAYS, REFRESH_AFTER_LESSONS, isMastered, newCard, review, unusedItems, type Importance, type ItemState } from './index';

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

  describe('ADR 0012 §5: mastered items are not refreshed, and the rest go by neglect too', () => {
    const DAY = 86_400_000;
    const day = (n: number) => new Date(t0.getTime() + n * DAY);
    /** A card reviewed `reps` times in all, last at `t0`, with the given stability and a far due date. */
    const card = (itemId: string, reps: number, stability: number, over: Partial<ItemState['card']> = {}): ItemState => ({
      itemId,
      card: { ...newCard(t0), state: 2, stability, reps, lapses: 0, last_review: t0.toISOString(), due: day(stability * 3).toISOString(), ...over },
    });

    it('leaves out a mastered item even though it is unused, keeps a weak or barely-tested one', () => {
      const states = [card('w.known', 8, 60), card('w.weak', 8, 5), card('w.fresh', 1, 60)];
      // The weak one first: R 0.72 against 0.96 outweighs the x3 neglect of the never-graded (but well remembered) one.
      expect(unusedItems(states, day(20), { lessonCompletedAt: [], importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['w.weak', 'w.fresh']);
      expect(isMastered(states[0]!.card, day(20))).toBe(true);
      expect(isMastered(states[2]!.card, day(20))).toBe(false); // reps 1: never graded since its intro
    });

    it('refreshes a mastered item again once the 60-day rule makes it due (it is then not mastered)', () => {
      // Stability below the known threshold (90 days, ADR 0037 §5): a known card is not due by the 60-day rule.
      const states = [card('w.known', 8, 80)];
      expect(unusedItems(states, day(MAX_UNSEEN_DAYS - 1), { lessonCompletedAt: [], importanceOf: tier3 })).toEqual([]);
      expect(unusedItems(states, day(MAX_UNSEEN_DAYS), { lessonCompletedAt: [], importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['w.known']);
    });

    it('a leech is unused like any other item (never mastered); a recovered one (stability back at 21+ days) can be mastered', () => {
      const states = [card('w.leech', 12, 15, { lapses: 4 }), card('w.recovered', 12, 60, { lapses: 4 })];
      expect(unusedItems(states, day(20), { lessonCompletedAt: [], importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['w.leech']);
    });

    it('among the unused, an item hardly ever graded comes before a well-tested one of the same tier and memory', () => {
      const states = [card('w.tested', 9, 5), card('w.once', 2, 5), card('w.never', 1, 5)];
      expect(unusedItems(states, day(20), { lessonCompletedAt: [], importanceOf: tier3 }).map((s) => s.itemId)).toEqual(['w.never', 'w.once', 'w.tested']);
      // ... but a never-graded rare word does not outrank an everyday word that is equally unused only by its tier.
      const importanceOf = (id: string): Importance => (id === 'w.core' ? 1 : 5);
      expect(unusedItems([card('w.core', 9, 5), card('w.rare', 1, 5)], day(20), { lessonCompletedAt: [], importanceOf }).map((s) => s.itemId)).toEqual(['w.core', 'w.rare']);
    });
  });
});
