import { describe, expect, it } from 'vitest';

import { derivePath, stepIdOf } from '../sync';
import { keepPlan, pathWithAbsentUnits, unitsToKeep, type PathStep } from './index';

/** A path of `units` units with `lessons` lessons each and a checkpoint after every unit. */
function pathOf(units: number, lessons = 2): PathStep[] {
  const steps: PathStep[] = [];
  for (let u = 1; u <= units; u++) {
    const id = `u${String(u).padStart(2, '0')}`;
    for (let l = 1; l <= lessons; l++) steps.push({ kind: 'lesson', lessonId: `${id}.l${l}` });
    steps.push({ kind: 'checkpoint', unitId: id });
  }
  return steps;
}
const done = (steps: PathStep[], count: number) => new Set(steps.slice(0, count).map(stepIdOf));
const stepsPerUnit = 3;

describe('unitsToKeep', () => {
  const steps = pathOf(6);

  it('at the very start keeps the first unit and the next two', () => {
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0 })).toEqual(['u01', 'u02', 'u03']);
  });

  it('keeps completed units, the current one and the next two: current first, then ahead, then completed', () => {
    const completed = done(steps, 2 * stepsPerUnit + 1); // u01, u02 done, u03.l1 done
    const nextIndex = derivePath(completed, steps).nextIndex;
    expect(steps[nextIndex]).toEqual({ kind: 'lesson', lessonId: 'u03.l2' });
    expect(unitsToKeep({ steps, completed, nextIndex })).toEqual(['u03', 'u04', 'u05', 'u01', 'u02']);
  });

  it('reports why each unit is kept: a started current unit is "current", not "completed"', () => {
    const completed = done(steps, 2 * stepsPerUnit + 1);
    expect(keepPlan({ steps, completed, nextIndex: 7 })).toEqual([
      { unitId: 'u03', reason: 'current' },
      { unitId: 'u04', reason: 'next' },
      { unitId: 'u05', reason: 'next' },
      { unitId: 'u01', reason: 'completed' },
      { unitId: 'u02', reason: 'completed' },
    ]);
  });

  it('a unit with one completed lesson counts as started', () => {
    const completed = new Set([stepIdOf(steps[0]!), stepIdOf(steps[3]!)]); // u01.l1 and u02.l1; the frontier is the second one
    expect(unitsToKeep({ steps, completed, nextIndex: 4 })).toEqual(['u02', 'u03', 'u04', 'u01']);
  });

  it('the lookahead stops at the end of the path', () => {
    expect(unitsToKeep({ steps, completed: done(steps, 4 * stepsPerUnit + 1), nextIndex: 4 * stepsPerUnit + 1 })).toEqual(['u05', 'u06', 'u01', 'u02', 'u03', 'u04']);
    expect(unitsToKeep({ steps, completed: done(steps, 5 * stepsPerUnit + 1), nextIndex: 5 * stepsPerUnit + 1 })).toEqual(['u06', 'u01', 'u02', 'u03', 'u04', 'u05']);
  });

  it('a finished path has no current unit and nothing ahead: only the completed units', () => {
    const all = done(steps, steps.length);
    expect(unitsToKeep({ steps, completed: all, nextIndex: steps.length })).toEqual(['u01', 'u02', 'u03', 'u04', 'u05', 'u06']);
    expect(keepPlan({ steps, completed: all, nextIndex: steps.length }).every((e) => e.reason === 'completed')).toBe(true);
  });

  it('honours the lookahead', () => {
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0, lookahead: 0 })).toEqual(['u01']);
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0, lookahead: 1 })).toEqual(['u01', 'u02']);
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0, lookahead: 4 })).toEqual(['u01', 'u02', 'u03', 'u04', 'u05']);
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0, lookahead: -3 })).toEqual(['u01']);
  });

  it('leaves out the units the learner removed, in every group', () => {
    const completed = done(steps, 2 * stepsPerUnit + 1);
    const removedByUser = new Set(['u01', 'u04']);
    expect(unitsToKeep({ steps, completed, nextIndex: 7, removedByUser })).toEqual(['u03', 'u05', 'u02']);
  });

  it('a removed unit does not pull the lookahead further', () => {
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0, removedByUser: new Set(['u02']) })).toEqual(['u01', 'u03']);
  });

  it('the current unit is never removable', () => {
    const completed = done(steps, 2 * stepsPerUnit + 1);
    expect(unitsToKeep({ steps, completed, nextIndex: 7, removedByUser: new Set(['u03', 'u05']) })).toEqual(['u03', 'u04', 'u01', 'u02']);
  });

  it('counts a unit that is no longer on the path when it has a completed step (after its pack was removed)', () => {
    const onDevice = pathOf(3).filter((s) => !(s.kind === 'lesson' ? s.lessonId.startsWith('u02.') : s.unitId === 'u02'));
    const completed = new Set(['lesson:u02.l1', 'lesson:u02.l2', 'checkpoint:u02', 'lesson:u01.l1']);
    expect(unitsToKeep({ steps: onDevice, completed, nextIndex: 2 })).toEqual(['u01', 'u03', 'u02']);
  });

  it('reads test-out and checkpoint ids too, and skips ids it does not know', () => {
    const completed = new Set(['unittest:u05', 'checkpoint:u04', 'weird', 'lesson:review.2026-10-05', 'fancy:u01']);
    expect(unitsToKeep({ steps: pathOf(6), completed, nextIndex: 0 })).toEqual(['u01', 'u02', 'u03', 'u04', 'u05']);
  });

  it('an out-of-range or negative frontier does not throw', () => {
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 999 })).toEqual([]);
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: -1 })).toEqual(['u01', 'u02', 'u03']);
    expect(unitsToKeep({ steps: [], completed: new Set(), nextIndex: 0 })).toEqual([]);
  });
});

describe('pathWithAbsentUnits', () => {
  const course = ['u00', 'u01', 'u02', 'u03', 'u04', 'u05'];

  it('adds one stand-in step per unit that has none, after the first unit that has steps', () => {
    const onDevice = pathOf(2); // u01, u02 on the device; u00 has no content at all
    const full = pathWithAbsentUnits(onDevice, course);
    expect(full).toEqual([
      ...onDevice,
      { kind: 'checkpoint', unitId: 'u03' },
      { kind: 'checkpoint', unitId: 'u04' },
      { kind: 'checkpoint', unitId: 'u05' },
    ]);
  });

  it('fills a gap in the middle, in course order', () => {
    const onDevice = pathOf(4).filter((s) => (s.kind === 'lesson' ? !s.lessonId.startsWith('u03.') : s.unitId !== 'u03'));
    const full = pathWithAbsentUnits(onDevice, course);
    const units = full.map((s) => (s.kind === 'lesson' ? s.lessonId.slice(0, 3) : s.unitId));
    expect(units.filter((u, i) => units.indexOf(u) === i)).toEqual(['u01', 'u02', 'u03', 'u04', 'u05']);
    expect(full.filter((s) => s.kind === 'checkpoint' && s.unitId === 'u03')).toHaveLength(1);
  });

  it('appends units the course does not list', () => {
    const full = pathWithAbsentUnits(pathOf(3), ['u01', 'u02']);
    expect(full).toEqual(pathOf(3));
  });

  it('lets the policy see the units after the last one on the device', () => {
    const onDevice = pathOf(2);
    const full = pathWithAbsentUnits(onDevice, course);
    const completed = new Set(onDevice.map(stepIdOf)); // everything on the device is finished
    const { nextIndex } = derivePath(completed, full);
    expect(unitsToKeep({ steps: full, completed, nextIndex })).toEqual(['u03', 'u04', 'u05', 'u01', 'u02']);
    // On the path as the device has it, there would be nothing to fetch ahead.
    expect(unitsToKeep({ steps: onDevice, completed, nextIndex: derivePath(completed, onDevice).nextIndex })).toEqual(['u01', 'u02']);
  });

  it('starts at the first unit with content: a learner at the start is not "at" section 0', () => {
    const full = pathWithAbsentUnits(pathOf(2), course);
    expect(unitsToKeep({ steps: full, completed: new Set(), nextIndex: 0 })).toEqual(['u01', 'u02', 'u03']);
  });
});
