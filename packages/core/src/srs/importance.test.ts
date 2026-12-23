import { default_request_retention } from 'ts-fsrs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_IMPORTANCE,
  LEECH_LAPSES,
  PRESSURE_UNIT_WEIGHT,
  PRIORITY_WEIGHT,
  TARGET_RETENTION,
  importanceOf,
  priorityWeight,
  targetRetention,
  type Importance,
} from './index';

const TIERS: Importance[] = [1, 2, 3, 4, 5];

describe('importance tiers (ADR 0008 §2)', () => {
  it('has the documented table', () => {
    expect(TIERS.map((t) => TARGET_RETENTION[t])).toEqual([0.93, 0.93, 0.9, 0.87, 0.85]);
    expect(TIERS.map((t) => PRIORITY_WEIGHT[t])).toEqual([3, 2, 1.5, 1, 0.7]);
    expect(LEECH_LAPSES).toBe(4);
  });
  it('the middle tier is the stock FSRS retention and the pressure unit', () => {
    expect(DEFAULT_IMPORTANCE).toBe(3);
    expect(TARGET_RETENTION[3]).toBe(default_request_retention);
    expect(PRESSURE_UNIT_WEIGHT).toBe(PRIORITY_WEIGHT[3]);
  });
  it('more important means at least the retention and a higher weight (tiers 1 and 2 share 0.93 since ADR 0037 §2)', () => {
    for (let i = 1; i < TIERS.length; i++) {
      expect(TARGET_RETENTION[TIERS[i - 1]!]).toBeGreaterThanOrEqual(TARGET_RETENTION[TIERS[i]!]);
      expect(PRIORITY_WEIGHT[TIERS[i - 1]!]).toBeGreaterThan(PRIORITY_WEIGHT[TIERS[i]!]);
    }
  });
  it('importanceOf reads the field and defaults to 3', () => {
    for (const t of TIERS) expect(importanceOf({ importance: t })).toBe(t);
    expect(importanceOf()).toBe(3);
    expect(importanceOf({})).toBe(3);
    expect(importanceOf({ importance: undefined })).toBe(3);
  });
  it('importanceOf ignores out-of-range or non-integer values', () => {
    for (const bad of [0, 6, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(importanceOf({ importance: bad })).toBe(3);
    }
  });
  it('targetRetention / priorityWeight look up by tier, with the same default', () => {
    expect(targetRetention(1)).toBe(0.93);
    expect(targetRetention(5)).toBe(0.85);
    expect(targetRetention()).toBe(0.9);
    expect(priorityWeight(2)).toBe(2);
    expect(priorityWeight(5)).toBe(0.7);
    expect(priorityWeight(undefined)).toBe(1.5);
    expect(priorityWeight(9)).toBe(1.5);
  });
});
