import { describe, expect, it } from 'vitest';
// @ts-expect-error: the validator's plain .mjs port has no types.
import * as port from '../../../../tools/validate-content/letters.mjs';
import { READING_LETTERS, arabicLetters, letterForms, letterOfCardTitle, lettersNotIn } from './letters';

describe('arabicLetters', () => {
  it('lists distinct letters in order and ignores vowel points, shadda and sukun', () => {
    expect(arabicLetters('بِنْت')).toEqual(['ب', 'ن', 'ت']);
    expect(arabicLetters('حُمُّص')).toEqual(['ح', 'م', 'ص']);
    expect(arabicLetters('باب')).toEqual(['ب', 'ا']);
  });

  it('counts hamza on any seat as ء, and the alif of آ not again', () => {
    expect(arabicLetters('أهلين')).toEqual(['ء', 'ه', 'ل', 'ي', 'ن']);
    expect(arabicLetters('إيمتى')).toEqual(['ء', 'ي', 'م', 'ت', 'ى']);
    expect(arabicLetters('آ')).toEqual(['ء']);
    expect(arabicLetters('سؤال')).toEqual(['س', 'ء', 'ا', 'ل']);
  });

  it('ignores tanwin, tatweel, digits, punctuation, spaces and Latin or Hebrew text', () => {
    expect(arabicLetters('شكراً!')).toEqual(['ش', 'ك', 'ر', 'ا']);
    expect(arabicLetters('بـ ـبـ ـب')).toEqual(['ب']);
    expect(arabicLetters('١٢ 12 abc שלום ؟')).toEqual([]);
  });

  it('keeps ة and ى apart from ه and ي', () => {
    expect(arabicLetters('مدرسة')).toEqual(['م', 'د', 'ر', 'س', 'ة']);
    expect(arabicLetters('على')).toEqual(['ع', 'ل', 'ى']);
  });

  it('has 31 reading letters with no duplicates', () => {
    expect(READING_LETTERS).toHaveLength(31);
    expect(new Set(READING_LETTERS).size).toBe(31);
  });
});

describe('lettersNotIn', () => {
  it('lists the letters a text needs beyond a known set', () => {
    const known = new Set(['ا', 'و', 'ي', 'ب', 'ت', 'ن']);
    expect(lettersNotIn('بيت', known)).toEqual([]);
    expect(lettersNotIn('ولد', known)).toEqual(['ل', 'د']);
  });
});

describe("the validator's port (tools/validate-content/letters.mjs)", () => {
  it('has the same letters and extracts the same', () => {
    expect(port.READING_LETTERS).toEqual([...READING_LETTERS]);
    for (const text of ['بِنْت', 'أَهْلاً وسَهْلاً', 'آسِف', 'مَسْؤول', 'شُكْراً', 'القُدْس ١٢٣', 'مُسْتَشْفى']) {
      expect(port.arabicLetters(text)).toEqual(arabicLetters(text));
    }
  });
});

describe('letterForms', () => {
  it('shows a joining letter alone, at the start, in the middle and at the end', () => {
    expect(letterForms('ب').map((f) => f.text)).toEqual(['ب', 'بـ', 'ـبـ', 'ـب']);
  });

  it('shows a letter that does not join the next one in two shapes', () => {
    expect(letterForms('ا').map((f) => f.text)).toEqual(['ا', 'ـا']);
    expect(letterForms('و')).toHaveLength(2);
  });
});

describe('letterOfCardTitle', () => {
  it('reads the letter a card title opens with', () => {
    expect(letterOfCardTitle('{ar:ب} היא בּ')).toBe('ب');
    expect(letterOfCardTitle('{ar:باب} דלת')).toBeUndefined();
    expect(letterOfCardTitle('מילה מחוברת')).toBeUndefined();
  });
});
