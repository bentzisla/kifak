import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson } from '@app/content-schema';
import {
  advance,
  correctRunTitle,
  createSession,
  finishSession,
  isCorrectRunMilestone,
  skipSpeakingFromHere,
  skipListeningFromHere,
  submit,
  type Answer,
  type SessionState,
} from './index';

const ctx = { addressGender: 'm' as const, lexicon: {} };
const open = { skipSpeaking: false, skipListening: false };

const choice: Exercise = { kind: 'read_select', prompt: { ar: 'لا', heTranslit: 'לַא' }, options: ['כן', 'לא'], answer: 1 };
const typed: Exercise = { kind: 'type_translit', prompt: { ar: 'الحمد لله', heTranslit: 'אִלְחַמְדִלְלַה' }, answers: ['אלחמדללה'] };

const RIGHT: Answer = { kind: 'choice', index: 1 };
const WRONG: Answer = { kind: 'choice', index: 0 };
const ALMOST: Answer = { kind: 'typed', mode: 'translit', text: 'אלחמדלה' };

function lessonOf(exercises: Exercise[]): Lesson {
  return { id: 't.run', type: 'intro', newItems: [], reviewItems: [], exercises };
}

/** Submit an answer for the current slot and advance. */
function play(s: SessionState, answer: Answer): SessionState {
  return advance(submit(s, answer, ctx).state);
}

describe('correctRun', () => {
  it('starts at zero', () => {
    const s = createSession(lessonOf([choice]), open);
    expect(s.correctRun).toBe(0);
    expect(s.longestCorrectRun).toBe(0);
  });

  it('increments on correct answers and tracks the longest', () => {
    let s = createSession(lessonOf([choice, choice, choice]), open);
    s = play(s, RIGHT);
    expect([s.correctRun, s.longestCorrectRun]).toEqual([1, 1]);
    s = play(s, RIGHT);
    s = play(s, RIGHT);
    expect([s.correctRun, s.longestCorrectRun]).toEqual([3, 3]);
  });

  it('resets on wrong but keeps the longest; the retry then counts like any answer', () => {
    let s = createSession(lessonOf([choice, choice, choice]), open);
    s = play(s, RIGHT);
    s = play(s, RIGHT);
    s = play(s, WRONG);
    expect([s.correctRun, s.longestCorrectRun]).toEqual([0, 2]);
    s = play(s, RIGHT); // the re-queued retry
    expect([s.correctRun, s.longestCorrectRun]).toEqual([1, 2]);
  });

  it('holds on almost', () => {
    let s = createSession(lessonOf([choice, typed, choice]), open);
    s = play(s, RIGHT);
    const r = submit(s, ALMOST, ctx);
    expect(r.result.verdict).toBe('almost');
    s = advance(r.state);
    expect([s.correctRun, s.longestCorrectRun]).toEqual([1, 1]);
    s = play(s, RIGHT);
    expect([s.correctRun, s.longestCorrectRun]).toEqual([2, 2]);
  });

  it('is untouched by the skip-from-here helpers', () => {
    let s = createSession(lessonOf([choice, choice]), open);
    s = play(s, RIGHT);
    for (const next of [skipSpeakingFromHere(s), skipListeningFromHere(s)]) {
      expect([next.correctRun, next.longestCorrectRun]).toEqual([1, 1]);
    }
  });

  it('finishSession reports the longest run', () => {
    const lesson = lessonOf([choice, choice, choice, choice]);
    let s = createSession(lesson, open);
    s = play(s, RIGHT);
    s = play(s, RIGHT);
    s = play(s, RIGHT);
    s = play(s, WRONG);
    s = play(s, RIGHT);
    expect(s.correctRun).toBe(1);
    expect(finishSession(s, lesson).longestCorrectRun).toBe(3);
  });
});

describe('isCorrectRunMilestone', () => {
  it('is true for 3, 5 and every multiple of 5 from 10', () => {
    for (const n of [3, 5, 10, 15, 20, 25, 100]) expect(isCorrectRunMilestone(n), String(n)).toBe(true);
  });
  it('is false otherwise', () => {
    for (const n of [-1, 0, 1, 2, 4, 6, 7, 8, 9, 11, 12, 13, 14, 16]) expect(isCorrectRunMilestone(n), String(n)).toBe(false);
  });
});

describe('correctRunTitle', () => {
  it('has fixed titles for 3, 5 and 10 and a generic one after', () => {
    expect(correctRunTitle(3)).toBe('שלוש ברצף!');
    expect(correctRunTitle(5)).toBe('חמש ברצף, אש! 🔥');
    expect(correctRunTitle(10)).toBe('עשר ברצף, אין עליך!');
    expect(correctRunTitle(15)).toBe('15 ברצף!');
    expect(correctRunTitle(20)).toBe('20 ברצף!');
  });
});
