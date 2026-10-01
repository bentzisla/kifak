import { describe, expect, it } from 'vitest';
import { dueItems, isDue, newCard, pickPracticeItems, review, type CardJson, type ItemState } from './index';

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
  it('pickPracticeItems caps at 15', () => {
    const many = Array.from({ length: 30 }, (_, i) => mk(`i${String(i).padStart(2, '0')}`, -i - 1));
    const picked = pickPracticeItems(many, t0);
    expect(picked).toHaveLength(15);
    expect(picked[0]?.itemId).toBe('i29');
    expect(pickPracticeItems(many, t0, 12)).toHaveLength(12);
    expect(pickPracticeItems(many, t0, 50)).toHaveLength(15);
    expect(pickPracticeItems(many.slice(0, 4), t0)).toHaveLength(4);
  });
});
