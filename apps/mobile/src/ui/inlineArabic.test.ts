import { describe, expect, it } from 'vitest';

import { ARABIC_FACE_SCALE } from './arabicFaceCore';
import { hasInlineArabic, inlineArabicFontSize, lineHeightWithInlineArabic } from './inlineArabic';
import { type } from './tokens';

describe('inline Arabic in a Hebrew line', () => {
  it('detects the markup', () => {
    expect(hasInlineArabic('לא אעשה (שלילת העתיד: {ar:مش رح} לפני פועל)')).toBe(true);
    expect(hasInlineArabic('לא אעשה')).toBe(false);
  });

  // Every Hebrew style that can carry content copy, in both faces: the line is tall enough for the Arabic run.
  for (const face of ['naskh', 'scheherazade'] as const) {
    for (const variant of ['heBody', 'heBodyStrong', 'heSmall', 'heH3', 'hePrompt', 'heCaption'] as const) {
      it(`${variant} with ${face}`, () => {
        const { fontSize, lineHeight } = type[variant];
        const ar = inlineArabicFontSize(fontSize, ARABIC_FACE_SCALE[face]);
        const lh = lineHeightWithInlineArabic(fontSize, lineHeight, ARABIC_FACE_SCALE[face]);
        expect(ar).toBeGreaterThanOrEqual(fontSize);
        expect(lh).toBeGreaterThanOrEqual(lineHeight);
        expect(lh).toBeGreaterThanOrEqual(ar * 1.8);
      });
    }
  }
});
