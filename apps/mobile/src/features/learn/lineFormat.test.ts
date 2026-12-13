import { describe, expect, it } from 'vitest';

import {
  durationHe,
  extrasCostLine,
  goOnToHe,
  goalLeftHe,
  levelEndNextLine,
  lineLevelLead,
  lineLevelShort,
  lineLevelTitle,
  spurSubtitle,
  spurTitle,
  spurTopics,
  stationLeftLine,
} from './lineFormat';

describe('the line\'s level names (ADR 0036 §1)', () => {
  it('names each stop of the line, short and in full', () => {
    expect(lineLevelShort('A2')).toBe('A2');
    expect(lineLevelShort('reading')).toBe('קריאה');
    expect(lineLevelShort('deep')).toBe('העמקה');
    expect(lineLevelTitle('A2')).toBe('\u200fA2 · מסתדר בחיי היום-יום');
    expect(lineLevelTitle('B1')).toBe('\u200fB1 · מסתדר ברוב המצבים');
    expect(lineLevelTitle('reading')).toBe('מסלול הקריאה');
    expect(lineLevelTitle('deep')).toBe('אחרי B2 · העמקה');
  });

  it('puts a right-to-left mark before a Latin level at the head of a Hebrew line, so the line still starts at the right ("A2 · הושלם")', () => {
    expect(lineLevelLead('A1')).toBe('\u200fA1');
    expect(lineLevelLead('B2')).toBe('\u200fB2');
    expect(lineLevelLead('reading')).toBe('קריאה');
    expect(lineLevelLead('deep')).toBe('העמקה');
  });
});

describe('durationHe', () => {
  it('says a time in days, weeks or months, rounded the way people say it', () => {
    expect(durationHe(1)).toBe('כיום');
    expect(durationHe(4)).toBe('כ-4 ימים');
    expect(durationHe(8)).toBe('כשבוע');
    expect(durationHe(14)).toBe('כשבועיים');
    expect(durationHe(24)).toBe('כ-3 שבועות');
    expect(durationHe(40)).toBe('כחודש');
    expect(durationHe(65)).toBe('כחודשיים');
    expect(durationHe(150)).toBe('כ-5 חודשים');
    expect(durationHe(400)).toBe('כשנה');
  });
});

describe('stationLeftLine (ADR 0036 §1)', () => {
  it('counts the lessons left to the level\'s end, with the time at the learner\'s own pace when there is one', () => {
    expect(stationLeftLine({ level: 'A2', stepsLeft: 29, estimated: false, days: 14 })).toBe('עוד 29 שיעורים עד סוף A2 · כשבועיים בקצב שלך');
    expect(stationLeftLine({ level: 'A2', stepsLeft: 1, estimated: false })).toBe('עוד שיעור אחד עד סוף A2');
  });

  it('a level in the path also counts its extension lessons not played yet', () => {
    expect(stationLeftLine({ level: 'A2', stepsLeft: 23, estimated: false, extrasLeft: 13, days: 40 })).toBe('עוד 23 שיעורים עד סוף A2, ועוד 13 של מילים נוספות · כחודש בקצב שלך');
  });

  it('a level whose units are not all written says so, and a finished one too', () => {
    expect(stationLeftLine({ level: 'B1', stepsLeft: 120, estimated: true })).toBe('עוד כ-120 שיעורים עד סוף B1');
    expect(stationLeftLine({ level: 'A1', stepsLeft: 0, estimated: false })).toBe('כל השיעורים של A1 נלמדו');
    expect(stationLeftLine({ level: 'reading', stepsLeft: 3, estimated: false })).toBe('עוד 3 שיעורים עד סוף מסלול הקריאה');
  });
});

describe('the spur of a level\'s extension words (ADR 0036 §4)', () => {
  const extras = { level: 'A2' as const, lessons: 20, lessonsDone: 0, words: 139, wordsLearned: 0, byUnit: [] };

  it('names the level, and says what it holds until the learner starts, then what was learned of it', () => {
    expect(spurTitle('A2')).toBe('מילים נוספות ל-A2');
    expect(spurTitle('deep')).toBe('מילים נוספות להעמקה');
    expect(spurSubtitle(extras)).toBe('לבחירה · 20 שיעורים · 139 מילים');
    expect(spurSubtitle({ ...extras, wordsLearned: 18 })).toBe('לבחירה · 18 מתוך 139 מילים');
  });

  it('shows a few topics, the part of a title before its colon, each once, then "ועוד"', () => {
    expect(spurTopics(['בגדים', 'עוד צבעים', 'חומרים: עץ, פלסטיק וכסף', 'בגדים: חורף'], 4)).toEqual(['בגדים', 'עוד צבעים', 'חומרים']);
    expect(spurTopics(['א', 'ב', 'ג', 'ד', 'ה'], 4)).toEqual(['א', 'ב', 'ג', 'ד', 'ועוד']);
  });
});

describe('extrasCostLine (ADR 0036 §6)', () => {
  it('shows the cost where the choice is made', () => {
    expect(extrasCostLine('A2', 20)).toBe('אחרי היעד של כל יחידה. מוסיף ל-A2 עוד 20 שיעורים.');
    expect(extrasCostLine('A2', 1)).toBe('אחרי היעד של כל יחידה. מוסיף ל-A2 עוד שיעור אחד.');
    expect(extrasCostLine('A2', 0)).toBe('אחרי היעד של כל יחידה.');
  });
});

describe('goalLeftHe (ADR 0036 §2)', () => {
  it('counts the lessons left to a goal', () => {
    expect(goalLeftHe(5)).toBe('עוד 5 שיעורים');
    expect(goalLeftHe(1)).toBe('עוד שיעור אחד');
    expect(goalLeftHe(0)).toBe('אפשר כבר עכשיו');
  });
});

describe('goOnToHe (ADR 0036 §7)', () => {
  it('names the level after the one that ended', () => {
    expect(goOnToHe('A1')).toBe('ממשיכים ל-A2');
    expect(goOnToHe('A2')).toBe('ממשיכים ל-B1');
    expect(goOnToHe('B2')).toBe('ממשיכים להעמקה');
  });
});

describe('levelEndNextLine (ADR 0036 §7)', () => {
  it('says what Continue starts after the level end', () => {
    expect(levelEndNextLine({ kind: 'lesson', unitLabel: 'יחידה 25', unitTitle: 'ברכות ונימוסים' })).toBe('יחידה 25 · ברכות ונימוסים');
    expect(levelEndNextLine({ kind: 'refresh' })).toBe('קודם רענון סוף החלק');
    expect(levelEndNextLine({ kind: 'review' })).toBe('קודם חזרה קצרה');
    expect(levelEndNextLine({ kind: 'catchUp' })).toBe('קודם שיעור השלמה');
    expect(levelEndNextLine({ kind: 'extra' })).toBe('קודם מילים נוספות');
    expect(levelEndNextLine({ kind: 'finished' })).toBe('עוד יחידות בדרך');
  });
});
