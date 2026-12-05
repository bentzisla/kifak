import { describe, expect, it } from 'vitest';

import { CHECKPOINT_MINUTES, LESSON_MINUTES, REVIEW_MINUTES, catchUpLine, heroDetail, heroMinutes, heroSubtitle, heroTitle, ringState, waitingLine } from './continueHero';

describe('heroMinutes', () => {
  it('estimates 5 for a lesson, 3 for a refresh, 8 for a checkpoint', () => {
    expect(heroMinutes('lesson')).toBe(LESSON_MINUTES);
    expect(LESSON_MINUTES).toBe(5);
    expect(heroMinutes('refresh')).toBe(REVIEW_MINUTES);
    expect(REVIEW_MINUTES).toBe(3);
    expect(heroMinutes('checkpoint')).toBe(CHECKPOINT_MINUTES);
    expect(CHECKPOINT_MINUTES).toBe(8);
  });
});

describe('heroTitle', () => {
  it('names a lesson by its own title, else by its number', () => {
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { lessonType: 'intro', lessonTitle: 'בבית הקפה' })).toBe('בבית הקפה');
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { refresh: false, lessonType: 'intro' })).toBe('שיעור 3');
    expect(heroTitle({ kind: 'lesson', lessonId: 'u10.l6' }, { lessonType: 'story' })).toBe('סיפור');
  });
  it('names the other steps, and the refresh wins over the path action', () => {
    expect(heroTitle({ kind: 'checkpoint', unitId: 'u01' }, { refresh: false })).toBe('נקודת ביקורת');
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { refresh: true })).toBe('רענון סוף החלק');
    // The gate decides in core (ADR 0009 §3): Continue's own action is the refresh.
    expect(heroTitle({ kind: 'refresh', sectionId: 1, count: 12 })).toBe('רענון סוף החלק');
  });
});

describe('an extension lesson in the path (ADR 0036 §6)', () => {
  it('is named by its own title, and says it is extra words', () => {
    expect(heroTitle({ kind: 'extra', lessonId: 'u21.l9' }, { lessonTitle: 'עוד צבעים' })).toBe('עוד צבעים');
    expect(heroTitle({ kind: 'extra', lessonId: 'u21.l9' })).toBe('שיעור 9');
    expect(heroSubtitle('extra', {})).toBe(`מילים נוספות, כ-${LESSON_MINUTES} דקות`);
    expect(heroDetail('extra', { unitLabel: 'יחידה 21' })).toBe(`מילים נוספות · יחידה 21 · ${LESSON_MINUTES}\u00A0דק׳`);
  });
});

describe('heroSubtitle', () => {
  it('says what comes and how long it takes, in one phrase', () => {
    expect(heroSubtitle('lesson', {})).toBe('השיעור הבא, כ-5 דקות');
    expect(heroSubtitle('checkpoint', {})).toBe('סוף היחידה, כ-8 דקות');
  });
  it('a refresh names its word count', () => {
    expect(heroSubtitle('refresh', {})).toBe('כ-3 דקות');
    expect(heroSubtitle('refresh', { refreshCount: 1 })).toBe('מילה אחת לרענון, כ-3 דקות');
    expect(heroSubtitle('refresh', { refreshCount: 12 })).toBe('12 מילים לרענון, כ-3 דקות');
  });
});

describe('ringState', () => {
  it('fills by today XP over the goal, capped at 1', () => {
    expect(ringState(10, 40)).toMatchObject({ fraction: 0.25, reached: false, done: 10, goal: 40 });
    expect(ringState(90, 40)).toMatchObject({ fraction: 1, reached: true });
  });
});

describe('waitingLine (ADR 0016 §3)', () => {
  it('names the items waiting in Practice', () => {
    expect(waitingLine('lesson', 12)).toBe('12 מילים מחכות לחזרה בתרגול');
    expect(waitingLine('checkpoint', 1)).toBe('מילה אחת מחכה לחזרה בתרגול');
  });

  it('says nothing when nothing is due or the path is finished', () => {
    expect(waitingLine('lesson', 0)).toBeNull();
    expect(waitingLine('finished', 5)).toBeNull();
  });
});

describe('heroDetail', () => {
  it('joins the step, the unit and the minutes with dots', () => {
    expect(heroDetail('lesson', { unitLabel: 'יחידה 3' })).toBe(`השיעור הבא · יחידה 3 · ${LESSON_MINUTES}\u00A0דק׳`);
    expect(heroDetail('refresh', { refreshCount: 12 })).toBe(`12 מילים לרענון · ${REVIEW_MINUTES}\u00A0דק׳`);
    expect(heroDetail('checkpoint', {})).toBe(`סוף היחידה · ${CHECKPOINT_MINUTES}\u00A0דק׳`);
  });
});

describe('catchUpLine (ADR 0023 §3 as amended 2026-11-15)', () => {
  it('says how many catch-up lessons are left and where the path goes on', () => {
    expect(catchUpLine(10, 'יחידה 31')).toBe('נשארו 10 שיעורי השלמה, ואז ממשיכים ביחידה 31');
    expect(catchUpLine(1, 'יחידה 31')).toBe('זה שיעור ההשלמה האחרון, ואז ממשיכים ביחידה 31');
    expect(catchUpLine(2, undefined)).toBe('נשארו 2 שיעורי השלמה');
  });
});
