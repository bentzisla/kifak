import { describe, expect, it } from 'vitest';

import { filledDraft, retryDraft } from './retryDraft';

describe('retryDraft', () => {
  it('keeps the right words as typed, with an empty place for each marked or missing word', () => {
    expect(
      retryDraft([
        { type: 'same', typed: 'كل', expected: 'كلّ' },
        { type: 'same', typed: 'عام', expected: 'عام' },
        { type: 'changed', typed: 'وانت', expected: 'وإنتو' },
        { type: 'missing', expected: 'يا' },
        { type: 'same', typed: 'بخير', expected: 'بخير!' },
        { type: 'extra', typed: 'كتير' },
      ]),
    ).toEqual(['كل عام', null, null, 'بخير']);
  });

  it('leaves one place for a word split in two or two words run together', () => {
    expect(
      retryDraft([
        { type: 'same', typed: 'عندي', expected: 'عندي' },
        { type: 'split', typed: 'اربع مية', expected: 'أربعمية' },
        { type: 'joined', typed: 'مابحب', expected: 'ما بحب' },
      ]),
    ).toEqual(['عندي', null, null]);
  });

  it('is empty without a word comparison or without a right word', () => {
    expect(retryDraft(undefined)).toEqual([]);
    expect(retryDraft([{ type: 'changed', typed: 'a', expected: 'b' }])).toEqual([]);
  });

  it('joins the words back into one answer once every place is filled', () => {
    expect(filledDraft(['كل عام', null, 'بخير'], ['وإنتو '])).toBe('كل عام وإنتو بخير');
    expect(filledDraft([null, 'بخير', null], ['كيفك', ' '])).toBeUndefined();
    expect(filledDraft(['كل عام'], [])).toBe('كل عام');
  });
});
