import { describe, expect, it } from 'vitest';
import type { LexiconItem } from '@app/content-schema';
import { normalizeArabicShadda, shaddaDistance } from '../answer-match/arabic';
import { constituentMatches, itemsForArabic } from './index';

/*
 * Homographs that only a shadda tells apart (bug hunt 2026-11-29): normalizeArabic drops the shadda, so على and عليّ,
 * خلص and خلّص were one key and an answer graded both cards. Ben's c.3alayy became a leech this way.
 */

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });

const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.3ala', text: ar('على') }),
    item({ id: 'c.3alayy', kind: 'chunk', text: ar('عليّ'), introducedIn: 'u20.l1' }),
    item({ id: 'w.khalas', text: ar('خلص') }),
    item({ id: 'c.khallis', kind: 'chunk', text: ar('خلّص') }),
    item({ id: 'c.biddi_arooh', kind: 'chunk', text: ar('بدّي أروح') }),
    item({ id: 'c.biddi_arawweh', kind: 'chunk', text: ar('بدّي أروّح') }),
    item({ id: 'w.sukkar', text: ar('سكّر') }),
    item({ id: 'c.sakker', kind: 'chunk', text: ar('سكّر') }),
    item({ id: 'w.ana', text: ar('أنا') }),
  ].map((i) => [i.id, i]),
);

describe('shaddaDistance', () => {
  it('counts the letters whose shadda differs', () => {
    expect(shaddaDistance(normalizeArabicShadda('بدّي أروح'), normalizeArabicShadda('بدّي أروّح'))).toBe(1);
    expect(shaddaDistance(normalizeArabicShadda('بدي أروح'), normalizeArabicShadda('بدّي أروّح'))).toBe(2);
    expect(shaddaDistance(normalizeArabicShadda('سُكَّر'), normalizeArabicShadda('سكّر'))).toBe(0);
  });
});

describe('itemsForArabic with shadda homographs', () => {
  it('picks the item the text spells', () => {
    expect(itemsForArabic(['على'], lexicon)).toEqual(['w.3ala']);
    expect(itemsForArabic(['عليّ'], lexicon)).toEqual(['c.3alayy']);
    expect(itemsForArabic(['خلّص'], lexicon)).toEqual(['c.khallis']);
    expect(itemsForArabic(['خلص'], lexicon)).toEqual(['w.khalas']);
    expect(itemsForArabic(['بدّي أروّح'], lexicon)).toEqual(['c.biddi_arawweh']);
  });

  it('a text that leaves a shadda out goes to the closest spelling', () => {
    expect(itemsForArabic(['بدي أروح'], lexicon)).toEqual(['c.biddi_arooh']);
  });

  it('the shadda decides before introducedBefore: عليّ never credits على', () => {
    const onlyEarly = (id: string) => id !== 'c.3alayy';
    expect(itemsForArabic(['عليّ'], lexicon, { introducedBefore: onlyEarly })).toEqual([]);
  });

  it('true homographs (the same spelling) keep both', () => {
    expect(itemsForArabic(['سكّر'], lexicon)).toEqual(['w.sukkar', 'c.sakker']);
  });
});

describe('constituentMatches with shadda homographs', () => {
  it('a one-word chunk in a sentence keeps the word it is not from being credited', () => {
    expect([...constituentMatches('أنا خلّص', lexicon).keys()]).toEqual(['w.ana']);
    expect([...constituentMatches('أنا خلص', lexicon).keys()]).toEqual(['w.ana', 'w.khalas']);
    expect([...constituentMatches('عليّ أنا', lexicon).keys()]).toEqual(['w.ana']);
  });

  it('of two chunks on the same words, the one the sentence spells', () => {
    expect([...constituentMatches('أنا بدّي أروّح', lexicon).keys()]).toEqual(['w.ana', 'c.biddi_arawweh']);
    expect([...constituentMatches('أنا بدّي أروح', lexicon).keys()]).toEqual(['w.ana', 'c.biddi_arooh']);
  });
});
