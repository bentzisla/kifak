import { describe, expect, it } from 'vitest';

import { sectionBoundary, sectionRefreshGate, stepOpens, unitIdOfStep, type PathStep, type SectionRefreshGate } from './index';

/*
 * The section refresh gate (ADR 0009 §3, amended 2026-10-10): the next section does not open until the refresh of
 * the finished section was played to the end, whatever path is taken to the next step.
 */

const lesson = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
const checkpoint = (unitId: string): PathStep => ({ kind: 'checkpoint', unitId });
// Section 1: u01 (two lessons + checkpoint), section 2: u02 (two lessons), section 3: u03 (one lesson).
const steps: PathStep[] = [lesson('u01.l1'), lesson('u01.l2'), checkpoint('u01'), lesson('u02.l1'), lesson('u02.l2'), lesson('u03.l1')];
const sectionOf = (unitId: string): number | undefined => ({ u01: 1, u02: 2, u03: 3 })[unitId];
const none = new Set<string>();

describe('sectionBoundary', () => {
  it('names the unit of a step', () => {
    expect(unitIdOfStep(lesson('u05.l3'))).toBe('u05');
    expect(unitIdOfStep(checkpoint('u05'))).toBe('u05');
  });
  it('is set only where the next step opens a new section, and at the end of the path', () => {
    expect(sectionBoundary(steps, 0, sectionOf)).toBeUndefined();
    expect(sectionBoundary(steps, 1, sectionOf)).toBeUndefined();
    expect(sectionBoundary(steps, 2, sectionOf)).toBeUndefined();
    expect(sectionBoundary(steps, 3, sectionOf)).toEqual({ sectionId: 1, stepId: 'checkpoint:u01', endOfPath: false });
    expect(sectionBoundary(steps, 4, sectionOf)).toBeUndefined();
    expect(sectionBoundary(steps, 5, sectionOf)).toEqual({ sectionId: 2, stepId: 'lesson:u02.l2', endOfPath: false });
    expect(sectionBoundary(steps, 6, sectionOf)).toEqual({ sectionId: 3, stepId: 'lesson:u03.l1', endOfPath: true });
  });
  it('is undefined for a unit the course does not place in a section', () => {
    expect(sectionBoundary(steps, 3, () => undefined)).toBeUndefined();
  });
});

describe('sectionRefreshGate', () => {
  const at = (nextIndex: number, count: number, refreshed: ReadonlySet<string> = none) =>
    sectionRefreshGate({ steps, nextIndex, sectionOf, refreshed, count });

  it('closes on the boundary while there is anything to refresh: a single item is enough', () => {
    expect(at(3, 12)).toEqual({ kind: 'refresh', sectionId: 1, stepId: 'checkpoint:u01', count: 12, endOfPath: false });
    expect(at(3, 1)).toMatchObject({ kind: 'refresh', count: 1 });
    expect(at(6, 1)).toMatchObject({ kind: 'refresh', sectionId: 3, endOfPath: true });
  });
  it('is open when there is nothing to refresh, in the middle of a section, and before the first step', () => {
    expect(at(3, 0)).toEqual({ kind: 'open' });
    expect(at(1, 40)).toEqual({ kind: 'open' });
    expect(at(0, 40)).toEqual({ kind: 'open' });
  });
  it('opens once the refresh of THIS section was finished, and only this one', () => {
    expect(at(3, 12, new Set(['checkpoint:u01']))).toEqual({ kind: 'open' });
    expect(at(3, 12, new Set(['lesson:u02.l2']))).toMatchObject({ kind: 'refresh', sectionId: 1 });
    expect(at(5, 12, new Set(['checkpoint:u01']))).toMatchObject({ kind: 'refresh', sectionId: 2 });
  });
  it('never sends a learner who already stands inside a later section back to a boundary they passed', () => {
    // Standing on u02.l2 with the refresh of section 1 never done: not a boundary, so open.
    expect(at(4, 40)).toEqual({ kind: 'open' });
  });
});

describe('stepOpens', () => {
  const closed: SectionRefreshGate = { kind: 'refresh', sectionId: 1, stepId: 'checkpoint:u01', count: 5, endOfPath: false };
  const open: SectionRefreshGate = { kind: 'open' };
  it('a finished step replays through a closed gate; the current step waits; a locked step never opens', () => {
    expect(stepOpens(closed, 2, 3)).toBe(true);
    expect(stepOpens(closed, 3, 3)).toBe(false);
    expect(stepOpens(closed, 4, 3)).toBe(false);
    expect(stepOpens(open, 3, 3)).toBe(true);
    expect(stepOpens(open, 4, 3)).toBe(false);
  });
});
