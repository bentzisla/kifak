import { describe, expect, it } from 'vitest';

import { CHECKPOINT_MINUTES, LESSON_MINUTES, REVIEW_MINUTES, heroMinutes, heroSubtitle, heroTitle, ringState, waitingLine } from './continueHero';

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
  it('names a lesson by its number and type', () => {
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { refresh: false, lessonType: 'intro' })).toBe('שיעור 3 · מילים חדשות');
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { refresh: false })).toBe('שיעור 3');
  });
  it('names a story lesson "סיפור" by its type, not by its number, and does not repeat it', () => {
    expect(heroTitle({ kind: 'lesson', lessonId: 'u10.l6' }, { lessonType: 'story' })).toBe('סיפור');
    // A lesson numbered 6 that is not a story keeps its number.
    expect(heroTitle({ kind: 'lesson', lessonId: 'u10.l6' }, { lessonType: 'real_life' })).toBe('שיעור 6 · מהחיים');
  });
  it('names the other steps, and the refresh wins over the path action', () => {
    expect(heroTitle({ kind: 'checkpoint', unitId: 'u01' }, { refresh: false })).toBe('אתגר דיבור');
    expect(heroTitle({ kind: 'lesson', lessonId: 'u01.l3' }, { refresh: true })).toBe('רענון סוף הסקשן');
    // The gate decides in core (ADR 0009 §3): Continue's own action is the refresh.
    expect(heroTitle({ kind: 'refresh', sectionId: 1, count: 12 })).toBe('רענון סוף הסקשן');
  });
});

describe('heroSubtitle', () => {
  it('joins the unit and the minutes', () => {
    expect(heroSubtitle('lesson', { unitNumber: 2 })).toBe('יחידה 2 · כ-5 דק׳');
    expect(heroSubtitle('checkpoint', { unitNumber: 2 })).toBe('יחידה 2 · כ-8 דק׳');
  });
  it('is just the minutes without a unit, and a refresh shows its word count', () => {
    expect(heroSubtitle('refresh', {})).toBe('כ-3 דק׳');
    expect(heroSubtitle('refresh', { refreshCount: 1 })).toBe('מילה אחת שלא תרגלתם מזמן · כ-3 דק׳');
    expect(heroSubtitle('refresh', { refreshCount: 12 })).toBe('12 מילים שלא תרגלתם מזמן · כ-3 דק׳');
  });
});

describe('ringState', () => {
  it('fills by today XP over the goal, capped at 1', () => {
    expect(ringState(10, 40)).toMatchObject({ fraction: 0.25, reached: false, done: 10, goal: 40 });
    expect(ringState(90, 40)).toMatchObject({ fraction: 1, reached: true });
  });
});

describe('waitingLine (ADR 0016 §3)', () => {
  it('names the due items, then the step Continue starts', () => {
    expect(waitingLine('lesson', 12)).toBe('12 מילים לחזרה בתרגול, ואז השיעור הבא');
    expect(waitingLine('lesson', 1)).toBe('מילה אחת לחזרה בתרגול, ואז השיעור הבא');
    expect(waitingLine('checkpoint', 3)).toBe('3 מילים לחזרה בתרגול, ואז אתגר הדיבור');
    expect(waitingLine('refresh', 2)).toBe('2 מילים לחזרה בתרגול, ואז רענון סוף הסקשן');
  });

  it('with nothing due names only the next step, and nothing when the path is finished', () => {
    expect(waitingLine('lesson', 0)).toBe('אין מילים לחזרה, ממשיכים לשיעור הבא');
    expect(waitingLine('checkpoint', 0)).toBe('אין מילים לחזרה, ממשיכים לאתגר הדיבור');
    expect(waitingLine('finished', 5)).toBeNull();
  });
});
