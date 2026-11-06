import type { Exercise } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { checkAnswer, type AnswerContext } from './answers';

const ar = (s: string) => ({ ar: s, heTranslit: 'x' });
const ctx: AnswerContext = { addressGender: 'm', lexicon: {} };
const ex: Exercise = { kind: 'tile_build', promptHe: 'x', answer: ar('بدّي قهوة وشوي سكّر'), distractors: ['شاي', 'مي'] };

describe('a wrong tile answer, word by word (the mockup wrong sheet)', () => {
  it('a wrong tile is a changed word', () => {
    const r = checkAnswer(ex, { kind: 'tiles', tiles: ['بدّي', 'شاي', 'وشوي', 'سكّر'] }, ctx);
    expect(r.verdict).toBe('wrong');
    expect(r.words?.filter((w) => w.type !== 'same')).toEqual([{ type: 'changed', typed: 'شاي', expected: 'قهوة' }]);
  });

  it('a missing tile is a missing word', () => {
    const r = checkAnswer(ex, { kind: 'tiles', tiles: ['بدّي', 'قهوة', 'سكّر'] }, ctx);
    expect(r.words?.filter((w) => w.type !== 'same')).toEqual([{ type: 'missing', expected: 'وشوي' }]);
  });

  it('the right tiles in another order give no word diff', () => {
    const r = checkAnswer(ex, { kind: 'tiles', tiles: ['قهوة', 'بدّي', 'وشوي', 'سكّر'] }, ctx);
    expect(r.verdict).toBe('wrong');
    expect(r.words).toBeUndefined();
  });
});
