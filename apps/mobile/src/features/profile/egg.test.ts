import { describe, expect, it } from 'vitest';

import { initialTapState, nextProverbIndex, registerTap, type TapState } from './egg';
import { proverbs } from './proverbs';

function tapAll(times: number[]): { state: TapState; triggeredAt: number[] } {
  let state = initialTapState;
  const triggeredAt: number[] = [];
  times.forEach((t, i) => {
    const r = registerTap(state, t);
    state = { count: r.count, lastAt: r.lastAt };
    if (r.triggered) triggeredAt.push(i + 1);
  });
  return { state, triggeredAt };
}

describe('registerTap', () => {
  it('triggers on the seventh tap within the window and resets', () => {
    const { state, triggeredAt } = tapAll([0, 500, 1000, 1500, 2000, 2500, 3000]);
    expect(triggeredAt).toEqual([7]);
    expect(state).toEqual(initialTapState);
  });

  it('does not trigger on six taps', () => {
    const { state, triggeredAt } = tapAll([0, 1, 2, 3, 4, 5]);
    expect(triggeredAt).toEqual([]);
    expect(state.count).toBe(6);
  });

  it('keeps counting while each gap is within five seconds, even when the whole run is longer', () => {
    expect(tapAll([0, 4000, 8000, 12000, 16000, 20000, 24000]).triggeredAt).toEqual([7]);
  });

  it('a gap of more than five seconds starts a new run', () => {
    const { triggeredAt, state } = tapAll([0, 1, 2, 3, 4, 5, 5006, 5007]);
    expect(triggeredAt).toEqual([]);
    expect(state.count).toBe(2);
  });

  it('a gap of exactly five seconds still counts', () => {
    expect(tapAll([0, 5000, 10000, 15000, 20000, 25000, 30000]).triggeredAt).toEqual([7]);
  });

  it('can trigger again after a trigger', () => {
    const run = [0, 1, 2, 3, 4, 5, 6];
    expect(tapAll([...run, ...run.map((t) => t + 100)]).triggeredAt).toEqual([7, 14]);
  });
});

describe('nextProverbIndex', () => {
  it('starts at the first proverb and wraps', () => {
    expect(nextProverbIndex(0, 8)).toBe(0);
    expect(nextProverbIndex(7, 8)).toBe(7);
    expect(nextProverbIndex(8, 8)).toBe(0);
    expect(nextProverbIndex(19, 8)).toBe(3);
  });

  it('is safe on bad input', () => {
    expect(nextProverbIndex(-3, 8)).toBe(0);
    expect(nextProverbIndex(Number.NaN, 8)).toBe(0);
    expect(nextProverbIndex(5, 0)).toBe(0);
  });

  it('matches the proverb list', () => {
    expect(proverbs).toHaveLength(8);
    for (const p of proverbs) expect(p.ar && p.heTranslit && p.meaningHe && p.whenHe).toBeTruthy();
  });
});
