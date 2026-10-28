import type { StoryExercise } from '@app/core';
import { describe, expect, it } from 'vitest';

import {
  INITIAL_FLOW,
  answerChecks,
  askedKind,
  bottomButton,
  openCheck,
  phraseIndexAt,
  recordFirst,
  solveOpen,
  stepForward,
  stepToCheck,
  storyRatio,
} from './storyFlow';

type Line = StoryExercise['lines'][number];
const line = (ar: string, check?: Line['check'], phrases?: Line['phrases']): Line => ({
  speaker: 'samira',
  text: { ar, heTranslit: 'x' },
  phrases: phrases ?? [{ ar, he: 'x' }],
  ...(check ? { check } : {}),
});
const meaning: Line['check'] = { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 };
const reply: Line['check'] = { kind: 'reply', distractors: [{ ar: 'لا', heTranslit: 'x' }, { ar: 'نعم', heTranslit: 'x' }] };
const build: Line['check'] = { kind: 'build' };

const lines = [line('أ ب'), line('ج د', meaning), line('هـ و', reply), line('ز ح ط', build), line('ي')];

describe('stepForward', () => {
  it('shows a line with a meaning check like any other; the check opens on the next press', () => {
    let f = stepForward(lines, INITIAL_FLOW, false).flow;
    expect(f).toMatchObject({ shown: 1, open: null });
    f = stepForward(lines, f, false).flow;
    expect(f).toMatchObject({ shown: 2, open: null });
    expect(openCheck(lines, f, false)).toBeNull();
    f = stepForward(lines, f, false).flow;
    expect(f).toMatchObject({ shown: 2, open: 1 });
    expect(openCheck(lines, f, false)).toEqual({ line: 1, kind: 'meaning' });
    f = solveOpen(lines, f);
    expect(f).toMatchObject({ shown: 2, open: null });
    expect(stepForward(lines, f, false).flow).toMatchObject({ shown: 2, open: 2 }); // the reply check, one press later
  });

  it('a reply and a build check never open in the same step as the previous line appears', () => {
    // line 1 (meaning) answered, line 2 is a reply: the press after the answer opens it, line 1 appeared earlier.
    const afterAnswer = { shown: 2, open: null, solved: [1] };
    expect(stepForward(lines, afterAnswer, false).flow).toMatchObject({ shown: 2, open: 2 });
    // line 3 is a build: its previous line (the reply) was shown by the answer, the build opens on the next press.
    const replySolved = solveOpen(lines, { shown: 2, open: 2, solved: [1] });
    expect(replySolved).toMatchObject({ shown: 3, open: null });
    expect(stepForward(lines, replySolved, false).flow).toMatchObject({ shown: 4, open: 3 });
  });

  it('a meaning check on the last line opens on a press, then the next press finishes', () => {
    const last = [line('أ'), line('ب', meaning)];
    let f = stepForward(last, stepForward(last, INITIAL_FLOW, false).flow, false).flow;
    expect(f).toMatchObject({ shown: 2, open: null });
    expect(stepForward(last, f, false).finished).toBe(false);
    f = stepForward(last, f, false).flow;
    expect(f).toMatchObject({ shown: 2, open: 1 });
    f = solveOpen(last, f);
    expect(stepForward(last, f, false).finished).toBe(true);
  });

  it('does not move while a check is open', () => {
    const f = { shown: 2, open: 1, solved: [] };
    expect(stepForward(lines, f, false)).toEqual({ flow: f, finished: false });
  });

  it('opens a reply check BEFORE its line, and the answer shows the line', () => {
    const open = stepForward(lines, { shown: 2, open: null, solved: [1] }, false).flow;
    expect(open).toMatchObject({ shown: 2, open: 2 });
    expect(openCheck(lines, open, false)).toEqual({ line: 2, kind: 'reply' });
    const solved = solveOpen(lines, open);
    expect(solved).toMatchObject({ shown: 3, open: null });
    expect(solved.solved).toContain(2);
  });

  it('opens a build check after its line, only when listening', () => {
    expect(stepForward(lines, { shown: 3, open: null, solved: [2] }, false).flow).toMatchObject({ shown: 4, open: 3 });
    expect(stepForward(lines, { shown: 3, open: null, solved: [2] }, true).flow).toMatchObject({ shown: 4, open: null });
  });

  it('drops an open build check when listening is switched off', () => {
    const f = { shown: 4, open: 3, solved: [] };
    expect(openCheck(lines, f, true)).toBeNull();
    expect(stepForward(lines, f, true).flow).toMatchObject({ shown: 5, open: null });
  });

  it('finishes after the last line', () => {
    expect(stepForward(lines, { shown: 5, open: null, solved: [] }, false).finished).toBe(true);
    expect(stepForward(lines, { shown: 4, open: null, solved: [] }, false).finished).toBe(false);
  });
});

describe('stepToCheck (straight to the questions)', () => {
  it('skips the lines and stops at each check in turn, then finishes', () => {
    let r = stepToCheck(lines, INITIAL_FLOW, false);
    expect(r).toMatchObject({ finished: false, flow: { shown: 2, open: 1 } });
    r = stepToCheck(lines, solveOpen(lines, r.flow), false);
    expect(r).toMatchObject({ finished: false, flow: { shown: 2, open: 2 } });
    r = stepToCheck(lines, solveOpen(lines, r.flow), false);
    expect(r).toMatchObject({ finished: false, flow: { shown: 4, open: 3 } });
    r = stepToCheck(lines, solveOpen(lines, r.flow), false);
    expect(r.finished).toBe(true);
  });

  it('leaves out the build check when the learner is not listening', () => {
    let r = stepToCheck(lines, INITIAL_FLOW, true);
    r = stepToCheck(lines, solveOpen(lines, r.flow), true);
    expect(r.flow.open).toBe(2);
    expect(stepToCheck(lines, solveOpen(lines, r.flow), true).finished).toBe(true);
  });

  it('an open check stays open', () => {
    const open = { shown: 2, open: 1, solved: [] };
    expect(stepToCheck(lines, open, false)).toEqual({ flow: open, finished: false });
  });
});

describe('askedKind', () => {
  it('leaves build out when silent, keeps the others', () => {
    expect(askedKind(lines[3], true)).toBeUndefined();
    expect(askedKind(lines[3], false)).toBe('build');
    expect(askedKind(lines[1], true)).toBe('meaning');
    expect(askedKind(lines[0], false)).toBeUndefined();
  });
});

describe('bottomButton', () => {
  it('starts, waits on a check, continues', () => {
    expect(bottomButton(false, false)).toEqual({ label: 'התחלה', disabled: false });
    expect(bottomButton(true, true)).toEqual({ label: 'המשך', disabled: true });
    expect(bottomButton(true, false)).toEqual({ label: 'המשך', disabled: false });
  });
});

describe('phraseIndexAt', () => {
  const l = line('أ ب ج د هـ', undefined, [
    { ar: 'أ ب', he: 'one' },
    { ar: 'ج', he: 'two' },
    { ar: 'د هـ', he: 'three' },
  ]);
  it('maps every word to the phrase it belongs to', () => {
    expect([0, 1, 2, 3, 4].map((i) => phraseIndexAt(l, i))).toEqual([0, 0, 1, 2, 2]);
  });
  it('is -1 outside the phrases', () => {
    expect(phraseIndexAt(l, 5)).toBe(-1);
  });
});

describe('first attempt', () => {
  it('keeps the first answer of a check, sorted by line', () => {
    let a = recordFirst({}, 3, { kind: 'choice', index: 2 });
    a = recordFirst(a, 1, { kind: 'choice', index: 0 });
    a = recordFirst(a, 3, { kind: 'choice', index: 1 });
    expect(answerChecks(a)).toEqual([
      { line: 1, answer: { kind: 'choice', index: 0 } },
      { line: 3, answer: { kind: 'choice', index: 2 } },
    ]);
  });
});

describe('storyRatio', () => {
  it('grows with lines and checks and is 1 only when finished', () => {
    const a = storyRatio(lines, INITIAL_FLOW, false, false);
    const b = storyRatio(lines, { shown: 3, open: null, solved: [1, 2] }, false, false);
    expect(a).toBe(0);
    expect(b).toBeGreaterThan(a);
    expect(storyRatio(lines, { shown: 5, open: null, solved: [1, 2, 3] }, false, false)).toBeLessThan(1);
    expect(storyRatio(lines, INITIAL_FLOW, false, true)).toBe(1);
  });
});
