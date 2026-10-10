import type { WordGloss } from '@app/core';
import { describe, expect, it } from 'vitest';

import { isGlossActive, nextGlossHint, type GlossHint } from './glossHint';

const g = (he: string): WordGloss => ({ itemId: 'c.x', ar: 'كتبت', he });

describe('nextGlossHint', () => {
  it('opens the tapped word with its meanings', () => {
    expect(nextGlossHint(null, 'a', [g('כתבתי')])).toEqual({ id: 'a', glosses: [g('כתבתי')] });
  });

  it('closes on a second tap of the same word', () => {
    const open: GlossHint = { id: 'a', glosses: [g('כתבתי')] };
    expect(nextGlossHint(open, 'a', [g('כתבתי')])).toBeNull();
  });

  it('moves to another word, even one spelled the same', () => {
    const open: GlossHint = { id: 'row1', glosses: [g('כתבתי')] };
    const next = nextGlossHint(open, 'row4', [g('היא כתבה')]);
    expect(next).toEqual({ id: 'row4', glosses: [g('היא כתבה')] });
  });

  it('closes when the tapped word has no meaning', () => {
    expect(nextGlossHint({ id: 'a', glosses: [g('x')] }, 'b', [])).toBeNull();
    expect(nextGlossHint(null, 'b', [])).toBeNull();
  });
});

describe('isGlossActive: one tapped word is active, not every word with the same text', () => {
  it('lights only the tapped token when two identical words are on screen', () => {
    // Two `كتبت` rows, ids from two GlossWord instances; the learner tapped the second.
    const hint = nextGlossHint(null, 'row4', [g('היא כתבה')]);
    expect(isGlossActive(hint?.id ?? null, 'row1')).toBe(false);
    expect(isGlossActive(hint?.id ?? null, 'row4')).toBe(true);
  });

  it('is false when nothing is open', () => {
    expect(isGlossActive(null, 'row1')).toBe(false);
  });
});
