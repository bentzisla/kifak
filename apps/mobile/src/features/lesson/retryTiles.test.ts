import { describe, expect, it } from 'vitest';

import { retryTiles, retryTilesNote } from './retryTiles';

const show = (placed: string, answer: string) =>
  retryTiles(placed.split(' '), answer.split(' ')).map((t) => (t === null ? '_' : t.wrong ? `*${t.text}${t.leavesGap ? '' : '!'}` : t.text)).join(' ');

describe('retryTiles', () => {
  const answer = 'كتير حلو. ممكن أستلف كمان واحد؟';

  it('marks only the wrong word and keeps the rest', () => {
    expect(show('كتير حلو. ممكن رجّعلي كمان واحد؟', answer)).toBe('كتير حلو. ممكن *رجّعلي كمان واحد؟');
  });

  it('opens a place for a missing word, and none for a word too many', () => {
    expect(show('كتير حلو. ممكن كمان واحد؟', answer)).toBe('كتير حلو. ممكن _ كمان واحد؟');
    expect(show('كتير حلو. بوصّلك ممكن أستلف كمان واحد؟', answer)).toBe('كتير حلو. *بوصّلك! ممكن أستلف كمان واحد؟');
  });

  it('a word in the wrong place is marked, and its own place opens', () => {
    expect(show('ب أ ج', 'أ ب ج')).toBe('*ب! أ _ ج');
  });

  it('marks everything when nothing is right', () => {
    expect(show('د ه', 'أ ب ج')).toBe('*د *ه _');
  });

  it('says what the marks mean', () => {
    const note = (placed: string) => retryTilesNote(retryTiles(placed.split(' '), ['أ', 'ب', 'ج']));
    expect(note('أ د ج')).toContain('המילה המסומנת');
    expect(note('د ه ج')).toContain('המילים המסומנות');
    expect(note('أ ج')).toContain('חסרה מילה');
  });
});
