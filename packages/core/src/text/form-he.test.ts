import { expect, it } from 'vitest';
import course from '../../../../generated/content/course.json';
import { itemHeForForm } from './word-gloss';
it('form he', () => {
  const lex = (course as any).lexicon;
  expect(itemHeForForm(lex['c.sharraftna'], 'شرّفتنا', 'm')).toBe('תודה שבאת (לגבר)');
  expect(itemHeForForm(lex['c.sharraftna'], 'شرّفتينا', 'm')).toBe('תודה שבאת (לאישה)');
  expect(itemHeForForm(lex['c.mumkin_tsa3edni'], 'ممكن تساعدني؟', 'f')).toBe('תוכלי לעזור לי?');
});
