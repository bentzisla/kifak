import type { Exercise, LexiconItem } from '@app/content-schema';
import { REMEDY_AUTHORED_INDEX } from '@app/core';
import { describe, expect, it } from 'vitest';

import { exerciseFacts } from './facts';

const exercise: Exercise = { kind: 'read_select', prompt: { ar: 'مرحبا', heTranslit: 'x' }, options: ['שלום', 'להתראות'], answer: 0 };
const base = { lessonId: 'u03.l2', authoredIndex: 4, exercise, gender: 'm' as const, lexicon: {} as Record<string, LexiconItem> };

describe('exerciseFacts', () => {
  it('names the lesson, the position and the kind', () => {
    expect(exerciseFacts(base)).toMatchObject({ lessonId: 'u03.l2', exerciseId: 'u03.l2#4', exerciseKind: 'read_select' });
  });

  it('has no answer and no verdict before grading, and does not mark a pick', () => {
    const f = exerciseFacts({ ...base, answer: { kind: 'choice', index: 1 } });
    expect(f).not.toHaveProperty('answer');
    expect(f).not.toHaveProperty('verdict');
    expect(f.prompt).not.toContain('◀');
  });

  it('adds the answer, the mark of the pick and the verdict once graded', () => {
    const f = exerciseFacts({ ...base, answer: { kind: 'choice', index: 1 }, result: { verdict: 'wrong', correctAnswer: 'שלום' } });
    expect(f.answer).toBe('2. להתראות');
    expect(f.prompt).toContain('2. להתראות ◀');
    expect(f.verdict).toBe('wrong');
  });

  it('numbers a warm-up slot apart from the lesson\'s own exercises', () => {
    expect(exerciseFacts({ ...base, authoredIndex: -1 }).exerciseId).toBe('u03.l2#w0');
    expect(exerciseFacts({ ...base, authoredIndex: -3 }).exerciseId).toBe('u03.l2#w2');
  });

  it('names the remedy slot apart from the warm-ups', () => {
    expect(exerciseFacts({ ...base, authoredIndex: REMEDY_AUTHORED_INDEX }).exerciseId).toBe('u03.l2#remedy');
  });

  it('keeps a review session\'s own id', () => {
    expect(exerciseFacts({ ...base, lessonId: 'review.2026-10-10' }).exerciseId).toBe('review.2026-10-10#4');
  });


  it('keeps the text of a tip for the sheet, from the card or from the unit', () => {
    const card: Exercise = { kind: 'tip_card', titleHe: 'כותרת', bodyHe: 'גוף' };
    expect(exerciseFacts({ ...base, exercise: card }).tip).toEqual({ titleHe: 'כותרת', bodyHe: 'גוף' });
    const grammar = { kind: 'grammar_tip' } as Exercise;
    const f = exerciseFacts({ ...base, exercise: grammar, grammarTip: { titleHe: 'טיפ', bodyHe: 'הסבר' } });
    expect(f.tip).toEqual({ titleHe: 'טיפ', bodyHe: 'הסבר' });
    expect(f.prompt).toContain('הסבר');
    expect(exerciseFacts({ ...base, exercise: grammar }).tip).toBeUndefined();
  });
});
