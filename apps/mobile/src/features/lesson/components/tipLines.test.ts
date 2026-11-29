import { describe, expect, it } from 'vitest';

import { hasListItems, noteLines, tipLines } from './tipLines';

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

describe('hasListItems', () => {
  it('finds a line that starts with "- ", and only at the start of a line', () => {
    expect(hasListItems('שלוש מילים:\n- {ar:زبّط} = תסדר!\n- {ar:انزبط} = הסתדר')).toBe(true);
    expect(hasListItems('- רק פריט אחד')).toBe(true);
    expect(hasListItems('ז-ב-ט, שורש אחד.\nבלי רשימה - רק מקף באמצע.')).toBe(false);
    expect(hasListItems('שורה אחת')).toBe(false);
  });
});

describe('noteLines', () => {
  it('keeps a one-paragraph note as one line', () => {
    expect(noteLines('אחת. שתיים? שלוש!')).toEqual(['אחת. שתיים? שלוש!']);
  });
  it('splits only where the author broke the line, list items included', () => {
    expect(noteLines('המשפטים האחרים:\n- {ar:بالآخر نمت} = בסוף ישנתי.\n\n  סוף.  ')).toEqual([
      'המשפטים האחרים:',
      '- {ar:بالآخر نمت} = בסוף ישנתי.',
      'סוף.',
    ]);
  });
});
