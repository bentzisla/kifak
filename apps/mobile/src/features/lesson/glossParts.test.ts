import { describe, expect, it } from 'vitest';

import { hebrewGlossParts } from './glossParts';

const tokens = (parts: { token: string }[]) => parts.map((p) => p.token).filter(Boolean);

describe('hebrewGlossParts', () => {
  it('splits content copy into words, stripping punctuation from the lookup token only', () => {
    const parts = hebrewGlossParts('מה שמעתם?');
    expect(tokens(parts)).toEqual(['מה', 'שמעתם']);
    expect(parts.map((p) => p.display).join('')).toBe('מה שמעתם?');
  });

  it('is glossable by default', () => {
    expect(hebrewGlossParts('איך אומרים:')).toEqual(hebrewGlossParts('איך אומרים:', true));
  });

  it('returns system copy as one plain part: no word can open a gloss', () => {
    for (const line of ['מה שמעתם?', 'מה זה אומר?', 'השלימו את המשפט', 'התאימו כל מילה לפירוש שלה', 'איך אומרים:']) {
      const parts = hebrewGlossParts(line, false);
      expect(tokens(parts)).toEqual([]);
      expect(parts).toEqual([{ token: '', display: line }]);
    }
  });

  it('returns nothing for an empty string', () => {
    expect(hebrewGlossParts('', false)).toEqual([]);
    expect(hebrewGlossParts('')).toEqual([]);
  });
});
