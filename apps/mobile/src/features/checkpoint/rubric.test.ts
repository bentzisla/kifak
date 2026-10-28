import { describe, expect, it } from 'vitest';

import { fromMemoryLine, rubricWithoutArabic } from './rubric';

describe('rubricWithoutArabic', () => {
  it.each([
    ['ברכת ערב נכונה ({ar:مسا الخير}) ולא ברכת בוקר', 'ברכת ערב נכונה ולא ברכת בוקר'],
    ['פנייה בצורה הנכונה לאבו סמיר ({ar:كيفَك} — לגבר)', 'פנייה בצורה הנכונה לאבו סמיר (… — לגבר)'],
    ['תשובה עם {ar:الحمد لله} והתאמת מגדר ({ar:منيح} / {ar:منيحة})', 'תשובה עם … והתאמת מגדר'],
    ['בקשה מנומסת: {ar:لو سمحت، في طاولة؟}', 'בקשה מנומסת'],
    ['תגובה: {ar:غالي}!', 'תגובה'],
    ['שאלה אחת לפחות מכל מילת שאלה: {ar:شو}, {ar:مين} ({ar:مع مين}), {ar:كيف}', 'שאלה אחת לפחות מכל מילת שאלה'],
    ['תשובה לשאלה על ילדים עם {ar:عندي} / {ar:ما عندي}', 'תשובה לשאלה על ילדים עם …'],
    ['מספר + שקל ביחיד', 'מספר + שקל ביחיד'],
  ])('%s', (line, expected) => expect(rubricWithoutArabic(line)).toBe(expected));
});

describe('fromMemoryLine', () => {
  it('counts answers from memory against the assessed lines, and is absent when nothing was assessed', () => {
    expect(fromMemoryLine({ assessed: true, assessedLines: 4, fromMemory: 3 })).toBe('3 מתוך 4 תשובות נאמרו מהזיכרון ונבדקו');
    expect(fromMemoryLine({ assessed: false })).toBeUndefined();
    expect(fromMemoryLine({ assessed: true })).toBeUndefined();
  });
});
