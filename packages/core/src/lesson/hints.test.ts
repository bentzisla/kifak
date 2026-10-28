import { describe, expect, it } from 'vitest';

import { inGlossSpan, isGlossActive, isRevealedAt, nextGlossHint, revealedOf, submitHintMode, withRevealed, type GlossHint } from './hints';
import type { WordGloss } from '../text/word-gloss';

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

describe('phrases and hints in the popup (ADR 0020)', () => {
  const phrase = { ar: 'كنت بشتغل', he: 'הייתי עובד', itemId: 'c.kunt_bashtghil' };
  const place = { group: 's1', index: 1 };

  it('a phrase alone opens the popup, and its words are marked together', () => {
    const hint = nextGlossHint(null, 's1:1', [], { phrase, span: { from: 0, to: 1 }, hint: false }, place);
    expect(hint).toEqual({ id: 's1:1', glosses: [], phrase, span: { group: 's1', from: 0, to: 1 }, place });
    expect(inGlossSpan(hint, false, { group: 's1', index: 0 })).toBe(true);
    expect(inGlossSpan(hint, false, { group: 's1', index: 2 })).toBe(false);
    expect(inGlossSpan(hint, false, { group: 's2', index: 0 })).toBe(false);
  });

  it('a hint not yet taken marks only the tapped word', () => {
    const hint = nextGlossHint(null, 's1:1', [g('אני עובד')], { phrase, span: { from: 0, to: 1 }, hint: true }, place);
    expect(hint?.hint).toBe(true);
    expect(inGlossSpan(hint, false, { group: 's1', index: 0 })).toBe(false);
    expect(inGlossSpan(hint, true, { group: 's1', index: 0 })).toBe(true);
  });
});

describe('production hints shown (ADR 0020 §5)', () => {
  const place = { group: 'p', index: 0 };

  it('a hint tapped on one word covers that word; a phrase covers its words', () => {
    const word = nextGlossHint(null, 'p:0', [{ itemId: 'w.fajaa', ar: 'وفجأة', he: 'פתאום' }], { hint: true }, place);
    expect(revealedOf(word)).toEqual({ ar: 'وفجأة', he: 'פתאום', itemId: 'w.fajaa', group: 'p', from: 0, to: 0 });
    const phrase = nextGlossHint(null, 'p:1', [{ itemId: 'c.x', ar: 'صارت الساعة', he: 'השעה נהייתה' }], { hint: true, span: { from: 1, to: 2 } }, { group: 'p', index: 1 });
    expect(revealedOf(phrase)).toMatchObject({ from: 1, to: 2 });
  });

  it('a gloss that is no hint is not recorded', () => {
    expect(revealedOf(nextGlossHint(null, 'p:0', [g('x')], { hint: false }, place))).toBeUndefined();
  });

  it('the same hint twice is one entry, and its words stay marked', () => {
    const r = revealedOf(nextGlossHint(null, 'p:0', [g('x')], { hint: true }, place));
    const list = withRevealed(withRevealed([], r), r);
    expect(list).toHaveLength(1);
    expect(isRevealedAt(list, { group: 'p', index: 0 })).toBe(true);
    expect(isRevealedAt(list, { group: 'p', index: 1 })).toBe(false);
  });
});

describe('submitHintMode', () => {
  it('makes the "show the answer" button of speak_respond a hint for the whole exercise (I10)', () => {
    expect(submitHintMode('speak_respond')).toBe('exercise');
  });

  it('follows the gloss rules for every other kind', () => {
    expect(submitHintMode('listen_select')).toBe('exercise');
    expect(submitHintMode('type_ar')).toBe('items');
    expect(submitHintMode('speak')).toBe('none');
    expect(submitHintMode('story')).toBe('none');
  });
});
