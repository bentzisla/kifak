import { describe, expect, it } from 'vitest';
import { parseLevelWords } from './levelVocab';

describe('parseLevelWords', () => {
  it('reads the level and items of every one-line row under words', () => {
    const text = [
      '# comment',
      'levels:   # level: [first, last]',
      '  A1: [u09, u16]',
      'words:',
      '  # Pronouns',
      '  - { level: A1, ar: أنا, he: אני, items: [w.ana] }',
      '  - { level: A1, ar: في, he: "ב-, בתוך", catchUp: u02, note: "taught later" }',
      '  - { level: A2, ar: شو, he: מה, items: [w.shu, f.shu_X] }  # trailing',
      '',
    ].join('\n');
    expect(parseLevelWords(text)).toEqual([{ level: 'A1', items: ['w.ana'] }, { level: 'A1' }, { level: 'A2', items: ['w.shu', 'f.shu_X'] }]);
  });

  it('refuses a row that is not a one-line flow mapping', () => {
    expect(() => parseLevelWords('words:\n  - level: A1\n    ar: أنا\n')).toThrow(/line 2/);
  });
});
