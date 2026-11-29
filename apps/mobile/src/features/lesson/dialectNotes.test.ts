import { describe, expect, it } from 'vitest';
import { checkAnswer, type DialectRule } from '@app/core';

import { DIALECT_NOTES, dialectNoteLines } from './dialectNotes';

describe('dialectNoteLines', () => {
  it('has a note for every rule core can report', () => {
    const rules: DialectRule[] = ['future', 'negation', 'last', 'keefHaal', 'pluralSuffix', 'when'];
    for (const r of rules) expect(DIALECT_NOTES[r]).toMatch(/\{ar:/);
  });

  it('gives one line per rule, none without rules', () => {
    expect(dialectNoteLines(['pluralSuffix', 'pluralSuffix'])).toEqual([DIALECT_NOTES.pluralSuffix]);
    expect(dialectNoteLines(undefined)).toEqual([]);
  });

  it('explains بيتكم typed for the taught بيتكو', () => {
    const r = checkAnswer({ kind: 'type_ar', promptHe: 'איפה הבית שלכם?', answers: ['وين بيتكو؟'] }, { kind: 'typed', text: 'وين بيتكم', mode: 'ar' }, { addressGender: 'm', lexicon: {} });
    expect(dialectNoteLines(r.dialect)[0]).toContain('נבלעת');
  });
});
