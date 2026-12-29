import { describe, expect, it } from 'vitest';
import type { CourseBundle } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { newCard, type ItemState } from '../srs';
import { dueToReview, foldRiders, itemsInside } from './riders';

/** ADR 0037 §4: a word inside a chunk that is waiting too rides in the chunk; real lexicon items. */
const lexicon = (course as unknown as CourseBundle).lexicon;
const now = new Date('2026-06-10T08:00:00Z');
const DAY = 86_400_000;

/** A reviewed card, due `overdue` days ago (negative: not due yet). */
function card(itemId: string, opts: { overdue?: number; stability?: number; lapses?: number; reps?: number } = {}): ItemState {
  const { overdue = 2, stability = 10, lapses = 0, reps = 4 } = opts;
  const last = new Date(now.getTime() - 20 * DAY);
  return {
    itemId,
    card: { ...newCard(last), state: 2, stability, reps, lapses, last_review: last.toISOString(), due: new Date(now.getTime() - overdue * DAY).toISOString() },
  };
}
const ids = (states: ItemState[]) => states.map((s) => s.itemId);

describe('itemsInside', () => {
  it('finds the words of a chunk', () => {
    expect([...itemsInside('c.kull_yom', lexicon)].sort()).toEqual(['w.kull', 'w.yom']);
    expect(itemsInside('c.ma_fi_wala_ishi', lexicon).has('c.ma_fi')).toBe(true);
  });

  it('keeps only what every form of the item shows', () => {
    // "شو هاد؟ / شو هاي؟": an exercise may show either, so only شو is surely graded with it.
    const inside = itemsInside('c.shu_hada', lexicon);
    expect(inside.has('w.shu')).toBe(true);
    expect(inside.has('w.hada')).toBe(false);
    expect(inside.has('w.hay')).toBe(false);
  });

  it('a one-word item has nothing inside', () => {
    expect(itemsInside('w.yom', lexicon).size).toBe(0);
  });
});

describe('foldRiders', () => {
  it('counts a two-word chunk and its two words as one item, in the place of the most urgent', () => {
    const states = [card('w.yom'), card('w.shukran'), card('c.kull_yom'), card('w.kull')];
    expect(ids(foldRiders(states, lexicon))).toEqual(['c.kull_yom', 'w.shukran']);
  });

  it('folds a chain into the outermost item', () => {
    const states = [card('w.fi'), card('c.ma_fi'), card('c.ma_fi_wala_ishi')];
    expect(ids(foldRiders(states, lexicon))).toEqual(['c.ma_fi_wala_ishi']);
  });

  it('a word whose chunk is not in the list keeps its place', () => {
    expect(ids(foldRiders([card('w.yom'), card('w.kull')], lexicon))).toEqual(['w.yom', 'w.kull']);
  });

  it('a leech or an item never recalled yet keeps its own place (it is re-taught with its intro card)', () => {
    const leech = card('w.yom', { lapses: 5, stability: 3 });
    const unlearned = card('w.kull', { reps: 1, stability: 0.2 });
    expect(ids(foldRiders([leech, unlearned, card('c.kull_yom')], lexicon))).toEqual(['w.yom', 'w.kull', 'c.kull_yom']);
  });

  it('two items with the same Arabic count once', () => {
    const a = itemsInside('c.katabt', lexicon).has('c.katbat');
    const b = itemsInside('c.katbat', lexicon).has('c.katabt');
    const folded = foldRiders([card('c.katbat'), card('c.katabt')], lexicon);
    expect(folded).toHaveLength(a && b ? 1 : 2);
  });

  it('does not modify its input', () => {
    const states = [card('w.yom'), card('c.kull_yom')];
    const copy = JSON.parse(JSON.stringify(states));
    foldRiders(states, lexicon);
    expect(states).toEqual(copy);
  });
});

describe('dueToReview', () => {
  it('folds only into a chunk that is due too', () => {
    const states = [card('w.yom'), card('w.kull'), card('c.kull_yom', { overdue: -5 })];
    expect(ids(dueToReview(states, now, lexicon))).toEqual(['w.yom', 'w.kull']);
    const allDue = [card('w.yom'), card('w.kull'), card('c.kull_yom')];
    expect(ids(dueToReview(allDue, now, lexicon))).toEqual(['c.kull_yom']);
  });
});
