import { describe, expect, it } from 'vitest';

import { derivePath } from '../sync/completion';
import { stepIdOf } from '../sync/stepId';
import { catchUpGate, catchUpLessons, catchUpLevelCap, cappedCompletedLessons, metItems } from './catchUp';
import { levelEstimate, LEVELS } from './level';
import { continueAction, continueLabel, stepStatus, type PathStep } from './path';

const lesson = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
// u07 gained l7 (a catch-up lesson) after the learner had finished u07 and started u08.
const steps: PathStep[] = [lesson('u07.l1'), lesson('u07.l7'), { kind: 'checkpoint', unitId: 'u07' }, lesson('u08.l1'), lesson('u08.l2')];
const completed = new Set(['u07.l1', 'u07', 'u08.l1'].map((id, i) => stepIdOf(i === 1 ? { kind: 'checkpoint', unitId: id } : lesson(id))));

describe('catch-up lessons (ADR 0023)', () => {
  const path = derivePath(completed, steps);

  it('a lesson inserted behind the frontier does not move the learner and is listed as catch-up', () => {
    expect(path).toEqual({ nextIndex: 4, newBefore: [1] });
    expect(catchUpLessons(steps, path.newBefore)).toEqual(['u07.l7']);
  });

  it('a catch-up step is drawn as new, not done', () => {
    expect(stepStatus(path, 0)).toBe('done');
    expect(stepStatus(path, 1)).toBe('new');
    expect(stepStatus(path, 4)).toBe('current');
    expect(stepStatus({ nextIndex: 4 }, 1)).toBe('done');
  });

  it('checkpoints behind the frontier are not catch-up', () => {
    expect(catchUpLessons(steps, [2])).toEqual([]);
  });

  it('Continue plays a catch-up lesson first only when the next lesson needs one of its words', () => {
    const catchUp = [{ lessonId: 'u07.l7', newItems: ['w.hadol', 'w.hadak'] }];
    const needs = catchUpGate({ catchUp, needed: new Set(['w.hadol', 'w.salam']), introduced: new Set() });
    expect(needs).toEqual({ kind: 'catchUp', lessonId: 'u07.l7' });
    expect(continueAction({ path: steps, state: path, catchUp: needs })).toEqual({ kind: 'catchUp', lessonId: 'u07.l7' });
    expect(catchUpGate({ catchUp, needed: new Set(['w.salam']), introduced: new Set() })).toEqual({ kind: 'open' });
    // Already met elsewhere (e.g. a test-out baseline or a review): nothing to catch up first.
    expect(catchUpGate({ catchUp, needed: new Set(['w.hadol']), introduced: new Set(['w.hadol']) })).toEqual({ kind: 'open' });
    expect(continueAction({ path: steps, state: path, catchUp: { kind: 'open' } })).toEqual({ kind: 'lesson', lessonId: 'u08.l2' });
  });

  it('the section refresh and a review step still come before a catch-up lesson', () => {
    const catchUp = { kind: 'catchUp', lessonId: 'u07.l7' } as const;
    expect(continueAction({ path: steps, state: path, catchUp, sectionRefresh: { kind: 'refresh', sectionId: 1, stepId: 'checkpoint:u07', count: 3, endOfPath: false } }).kind).toBe('refresh');
  });

  it('labels the catch-up Continue', () => {
    expect(continueLabel({ kind: 'catchUp', lessonId: 'u07.l7' }, { unitNumber: 7, unitTitleHe: 'המשפחה' })).toEqual({
      caption: 'קודם שיעור השלמה קצר',
      detail: 'יחידה 7 · המשפחה',
      accessibilityLabel: 'המשך, קודם שיעור השלמה קצר, יחידה 7 · המשפחה',
    });
  });
});

describe('the level waits for catch-up lessons (ADR 0023 §5)', () => {
  const A1 = LEVELS.indexOf('A1'), A2 = LEVELS.indexOf('A2'), B1 = LEVELS.indexOf('B1');
  // Section 1 (u01–u08) 40 lessons, Section 2 (u09–u16) 48, Section 3 (u17–u24) 48.
  const sections = [{ id: 1, plannedLessons: 40 }, { id: 2, plannedLessons: 48 }, { id: 3, plannedLessons: 48 }];

  it('caps below the first level whose last unit is at or after the lesson unit', () => {
    expect(catchUpLevelCap(['u07.l7'])).toBe(A1);
    expect(catchUpLevelCap(['u16.l8'])).toBe(A1);
    expect(catchUpLevelCap(['u17.l7', 'u24.l7'])).toBe(A2);
    expect(catchUpLevelCap(['u21.l7', 'u10.l7'])).toBe(A1);
    expect(catchUpLevelCap(['u30.l7'])).toBe(B1);
    expect(catchUpLevelCap([])).toBeUndefined();
  });

  it('keeps the shown level below the cap however far the learner is', () => {
    const lessons = 136; // the end of Section 3: A2 on the scale (ADR 0027 §1)
    expect(levelEstimate({ sections, completedLessons: lessons, dailyGoalMinutes: 10 }).level).toBe('A2');
    const capped = cappedCompletedLessons(sections, lessons, A2);
    expect(levelEstimate({ sections, completedLessons: capped, dailyGoalMinutes: 10 }).level).toBe('A1');
    expect(capped).toBe(135); // one lesson short of the end of Section 3
    // One level at most (ADR 0023 §5 as amended 2026-11-09): an open u07 catch-up lesson holds A2 back to the top of A1,
    // not to the end of Section 2's lower band.
    expect(cappedCompletedLessons(sections, lessons, A1)).toBe(135);
    expect(levelEstimate({ sections, completedLessons: cappedCompletedLessons(sections, lessons, A1), dailyGoalMinutes: 10 }).level).toBe('A1');
    expect(cappedCompletedLessons(sections, 100, A1)).toBe(87); // past U16 (A1 reached): held just below A1, one level down
    expect(cappedCompletedLessons(sections, lessons, undefined)).toBe(lessons);
    expect(cappedCompletedLessons(sections, 20, A2)).toBe(20); // already below the cap
  });
});

describe('metItems', () => {
  it('lists what a played lesson uses without teaching it, never its own new items', () => {
    const lexicon = {} as Record<string, never>;
    const u05 = { newItems: ['w.mahatta'], reviewItems: [], exercises: [] };
    const u13 = { newItems: ['w.other'], reviewItems: ['w.mahatta'], exercises: [] };
    expect([...metItems([u05], lexicon)]).toEqual([]);
    expect([...metItems([u05, u13], lexicon)]).toEqual(['w.mahatta']);
  });
});
