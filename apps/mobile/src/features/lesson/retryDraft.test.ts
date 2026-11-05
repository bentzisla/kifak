import { describe, expect, it } from 'vitest';

import { retryDraft } from './retryDraft';

describe('retryDraft', () => {
  it('keeps the right words as typed and drops the marked ones', () => {
    expect(
      retryDraft([
        { type: 'same', typed: 'كل', expected: 'كلّ' },
        { type: 'same', typed: 'عام', expected: 'عام' },
        { type: 'changed', typed: 'وانت', expected: 'وإنتو' },
        { type: 'missing', expected: 'يا' },
        { type: 'same', typed: 'بخير', expected: 'بخير!' },
        { type: 'extra', typed: 'كتير' },
      ]),
    ).toBe('كل عام بخير');
  });

  it('is empty without a word comparison or without a right word', () => {
    expect(retryDraft(undefined)).toBe('');
    expect(retryDraft([{ type: 'changed', typed: 'a', expected: 'b' }])).toBe('');
  });
});
