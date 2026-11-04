import { describe, expect, it } from 'vitest';
import { promptAids } from './readingDrill';

describe('promptAids (ADR 0025 §6)', () => {
  it('hides the transliteration and the gloss of a reading drill until it is answered', () => {
    expect(promptAids(true, 'answering', true)).toEqual({ showTranslit: false, glossOff: true });
  });

  it('shows them again in the feedback phase, as the setting says', () => {
    expect(promptAids(true, 'feedback', true)).toEqual({ showTranslit: true, glossOff: false });
    expect(promptAids(true, 'feedback', false)).toEqual({ showTranslit: false, glossOff: false });
  });

  it('changes nothing outside a reading unit', () => {
    expect(promptAids(false, 'answering', true)).toEqual({ showTranslit: true, glossOff: false });
    expect(promptAids(false, 'answering', false)).toEqual({ showTranslit: false, glossOff: false });
  });
});
