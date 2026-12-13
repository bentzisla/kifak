import { describe, expect, it } from 'vitest';

import { formatMonths, formatPaceMinutes, goalPaceText, iso, levelGapText, percentHe } from './levelFormat';

describe('formatMonths', () => {
  it('speaks months under a year, then years in halves', () => {
    expect(formatMonths(0.4)).toBe('כשבועיים');
    expect(formatMonths(0.02)).toBe('יום או יומיים');
    expect(formatMonths(0.15)).toBe('כ-5 ימים');
    expect(formatMonths(0.9)).toBe('כ-4 שבועות');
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

describe('goalPaceText (ADR 0028 §4)', () => {
  const est = { nextLevel: 'A1', lessonsToNext: 100, monthsToNext: 2 };

  it('says what the goal means in time to the end of the next level, and never names a time to B2 from here', () => {
    expect(goalPaceText(15, est)).toBe(`ב-15 דקות ביום: בערך חודשיים עד סוף החומר של ${iso('A1')}. זה היעד המומלץ.`);
  });

  it('says plainly that 5 minutes keeps a habit and moves slowly, and recommends 15', () => {
    const text = goalPaceText(5, { ...est, monthsToNext: 6 });
    expect(text).toContain('שומרות על הרגל, אבל ההתקדמות איטית');
    expect(text).toContain('ההמלצה: 15 דקות');
  });

  it('recommends 15 below it and adds nothing above it', () => {
    expect(goalPaceText(10, est)).toContain('ההמלצה: 15 דקות ביום.');
    expect(goalPaceText(30, est).endsWith(`${iso('A1')}.`)).toBe(true);
  });

  it('gives only the advice when there is no next level or nothing is left to it', () => {
    expect(goalPaceText(15, { lessonsToNext: 0, monthsToNext: 0 })).toBe('זה היעד המומלץ.');
    expect(goalPaceText(30, { nextLevel: 'B2', lessonsToNext: 0, monthsToNext: 0 })).toBe('');
  });
});

describe('levelGapText', () => {
  const A2 = iso('A2');
  const A1 = iso('A1');

  it('says how many untaught words must still come in before the level can be proven (Ben, 2026-11-29)', () => {
    expect(levelGapText({ level: 'A2', words: 448, untaught: 121, untaughtAllowed: 44, missingToProve: 77 })).toBe(
      `ברשימת המילים של ${A2} יש 121 מתוך 448 שהקורס עוד לא מלמד. כדי שאפשר יהיה להוכיח את ${A2}, עוד 77 מהן צריכות להיכנס לקורס (עד 44 יכולות לחסור). הן ייכנסו בשיעורים חדשים.`,
    );
  });

  it('says so when the untaught words do not stand in the way', () => {
    expect(levelGapText({ level: 'A1', words: 184, untaught: 10, untaughtAllowed: 18, missingToProve: 0 })).toBe(
      `ברשימת המילים של ${A1} יש 10 מתוך 184 שהקורס עוד לא מלמד. הן לא מונעות להוכיח את ${A1} (עד 18 יכולות לחסור), והן ייכנסו בשיעורים חדשים.`,
    );
    expect(levelGapText({ level: 'A1', words: 20, untaught: 1, untaughtAllowed: 2, missingToProve: 0 })).toBe(
      `ברשימת המילים של ${A1} יש מילה אחת מתוך 20 שהקורס עוד לא מלמד. היא לא מונעת להוכיח את ${A1} (עד 2 יכולות לחסור), והיא תיכנס בשיעורים חדשים.`,
    );
  });

  it('uses the singular, and "all of them" when none may stay untaught', () => {
    expect(levelGapText({ level: 'A2', words: 20, untaught: 3, untaughtAllowed: 2, missingToProve: 1 })).toBe(
      `ברשימת המילים של ${A2} יש 3 מתוך 20 שהקורס עוד לא מלמד. כדי שאפשר יהיה להוכיח את ${A2}, עוד אחת מהן צריכה להיכנס לקורס (עד 2 יכולות לחסור). הן ייכנסו בשיעורים חדשים.`,
    );
    expect(levelGapText({ level: 'A2', words: 5, untaught: 2, untaughtAllowed: 0, missingToProve: 2 })).toBe(
      `ברשימת המילים של ${A2} יש 2 מתוך 5 שהקורס עוד לא מלמד. כדי שאפשר יהיה להוכיח את ${A2}, כולן צריכות להיכנס לקורס (אף מילה לא יכולה לחסור). הן ייכנסו בשיעורים חדשים.`,
    );
    expect(levelGapText({ level: 'A2', words: 12, untaught: 2, untaughtAllowed: 1, missingToProve: 1 })).toContain('(רק מילה אחת יכולה לחסור)');
  });
});
