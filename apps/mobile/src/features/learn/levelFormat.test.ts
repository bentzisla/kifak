import { describe, expect, it } from 'vitest';

import { formatMonths, formatPaceMinutes, iso, percentHe } from './levelFormat';

describe('formatMonths', () => {
  it('speaks months under a year, then years in halves', () => {
    expect(formatMonths(0.4)).toBe('פחות מחודש');
    expect(formatMonths(1)).toBe('חודש');
    expect(formatMonths(2)).toBe('חודשיים');
    expect(formatMonths(5)).toBe('5 חודשים');
    expect(formatMonths(12)).toBe('כשנה');
    expect(formatMonths(18)).toBe('כשנה וחצי');
    expect(formatMonths(24)).toBe('כשנתיים');
    expect(formatMonths(96)).toBe('כ-8 שנים');
    expect(formatMonths(90)).toBe('כ-7 שנים וחצי');
  });
});

describe('formatPaceMinutes', () => {
  it('uses the Hebrew singular and dual', () => {
    expect(formatPaceMinutes(1)).toBe('דקה אחת');
    expect(formatPaceMinutes(2)).toBe('שתי דקות');
    expect(formatPaceMinutes(12.4)).toBe('12 דקות');
  });
});

describe('percentHe', () => {
  it('rounds and clamps', () => {
    expect(percentHe(0.404)).toBe('40%');
    expect(percentHe(-1)).toBe('0%');
    expect(percentHe(3)).toBe('100%');
  });
});

describe('iso', () => {
  it('wraps a level name in a left-to-right isolate', () => {
    expect(iso('B2')).toBe('⁦B2⁩');
  });
});

describe('what each level means (ADR 0027 §3)', () => {
  it('has the CEFR can-do lines and the Israel paragraph for every level on the scale', async () => {
    const { SCALE_LEVELS } = await import('@app/core');
    const { CAN_DO, IN_ISRAEL } = await import('./levelFormat');
    for (const lv of SCALE_LEVELS) {
      expect(CAN_DO[lv]?.listening, lv).toBeTruthy();
      expect(CAN_DO[lv]?.interaction, lv).toBeTruthy();
      expect(CAN_DO[lv]?.production, lv).toBeTruthy();
      expect(IN_ISRAEL[lv], lv).toBeTruthy();
    }
  });
});
