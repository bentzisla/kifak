import { describe, expect, it } from 'vitest';

import { HISTORY_LEGEND, historyA11y, historyPeakLabel, historySummary } from './historyCaption';

describe('historySummary', () => {
  it('says plainly what was earned over how many days', () => {
    expect(historySummary(124, 9, 30)).toBe('ב-30 הימים האחרונים נצברו 124 XP, ב-9 ימים של לימוד.');
    expect(historySummary(40, 1, 7)).toBe('ב-7 הימים האחרונים נצברו 40 XP, ביום אחד של לימוד.');
  });
  it('says so when nothing was earned', () => {
    expect(historySummary(0, 0, 30)).toBe('עוד לא נצבר XP ב-30 הימים האחרונים.');
  });
});

describe('historyPeakLabel', () => {
  it('names the tallest bar, and is absent for an empty range', () => {
    expect(historyPeakLabel(85)).toBe('היום הכי חזק: 85 XP');
    expect(historyPeakLabel(0)).toBeUndefined();
  });
});

describe('legend and screen-reader text', () => {
  it('explains what a bar is and how to read today and idle days', () => {
    expect(HISTORY_LEGEND).toContain('כל עמודה היא יום אחד');
    expect(HISTORY_LEGEND).toContain('היום מודגשת');
    expect(HISTORY_LEGEND).toContain('פס אפור');
  });
  it('the screen-reader text is the legend plus the summary', () => {
    expect(historyA11y(124, 9, 30)).toBe(`${HISTORY_LEGEND} ${historySummary(124, 9, 30)}`);
  });
});
