import type { LexiconItem } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { checkAnswer, sayCandidates, spokenCandidates, withDigitNumbers } from './answers';

const item = (id: string, ar: string, he: string): LexiconItem =>
  ({ id, kind: 'word', text: { ar, heTranslit: 'x' }, he: [he], reviewStatus: 'draft', introducedIn: 'u06.l7', tags: [], audio: [] }) as unknown as LexiconItem;
const lexicon: Record<string, LexiconItem> = {
  'w.sittmiyye': item('w.sittmiyye', 'ستّمية', 'שש מאות (600)'),
  'w.khamse': item('w.khamse', 'خمسة', 'חמש (5)'),
};

describe('numbers the recognizer writes as digits (Ben, u05.l7, 2026-11-09)', () => {
  it('adds the digits of a whole number and of a number word inside a sentence', () => {
    expect(withDigitNumbers(['ستّمية'], lexicon)).toEqual(['ستّمية', '600', '٦٠٠']);
    expect(withDigitNumbers(['عندي خمسة ولاد'], lexicon)).toEqual(['عندي خمسة ولاد', 'عندي 5 ولاد', 'عندي ٥ ولاد']);
    expect(withDigitNumbers(['مرحبا'], lexicon)).toEqual(['مرحبا']);
  });

  it('grades "600" right for ستّمية, and "700" wrong', () => {
    const ex = { kind: 'say_he_to_ar', promptHe: 'שש מאות (600)', target: { ar: 'ستّمية', heTranslit: 'x' } } as const;
    const ctx = { addressGender: 'm' as const, lexicon };
    expect(checkAnswer(ex as never, { kind: 'stt', transcript: '600' }, ctx).verdict).toBe('correct');
    expect(checkAnswer(ex as never, { kind: 'stt', transcript: '700' }, ctx).verdict).toBe('wrong');
  });
});

describe('the live check scores against what the engine grades (Ben, u08.l8, 2026-11-09)', () => {
  it('either half of an "A / B" target', () => {
    const c = sayCandidates(['إلو / إلها'], { addressGender: 'm', lexicon: {} });
    expect(c).toContain('إلو');
    expect(c).toContain('إلها');
  });

  it('a spoken answer without its vocative', () => {
    expect(spokenCandidates(['ولو يا سميرة!'], {})).toContain('ولو!');
  });
});
