import { describe, expect, it } from 'vitest';

import { tipLines } from './tipLines';

describe('tipLines', () => {
  it('puts each sentence of a one-paragraph body on its own line', () => {
    expect(tipLines('אחת. שתיים? שלוש!')).toEqual(['אחת.', 'שתיים?', 'שלוש!']);
  });
  it('keeps hand-written lines', () => {
    expect(tipLines('אחת. עוד\n- שתיים')).toEqual(['אחת. עוד', '- שתיים']);
  });
  it('never splits inside a marked span (u08.l6 report)', () => {
    expect(tipLines('{b:אישה}, מיחידת המשפחה. כשלא שמעת טוב אומרים {ar:ما فهمت. كمان مرّة}. סוף.')).toEqual([
      '{b:אישה}, מיחידת המשפחה.',
      'כשלא שמעת טוב אומרים {ar:ما فهمت. كمان مرّة}.',
      'סוף.',
    ]);
  });
  it('splits right after a span that ends a sentence', () => {
    expect(tipLines('אומרים {ar:شو؟} ואז. {b:כן}. שתיים')).toEqual(['אומרים {ar:شو؟} ואז.', '{b:כן}.', 'שתיים']);
  });
});
