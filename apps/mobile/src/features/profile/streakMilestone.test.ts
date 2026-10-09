import { describe, expect, it } from 'vitest';

import { nextStreakMilestone, streakMilestoneLine } from './streakMilestone';

describe('nextStreakMilestone', () => {
  it('is the first of 3, 7, 14, 30, 50, 100, 200, 365 above the streak', () => {
    expect(nextStreakMilestone(0)).toBe(3);
    expect(nextStreakMilestone(2)).toBe(3);
    expect(nextStreakMilestone(3)).toBe(7);
    expect(nextStreakMilestone(6)).toBe(7);
    expect(nextStreakMilestone(13)).toBe(14);
    expect(nextStreakMilestone(29)).toBe(30);
    expect(nextStreakMilestone(30)).toBe(50);
    expect(nextStreakMilestone(99)).toBe(100);
    expect(nextStreakMilestone(199)).toBe(200);
    expect(nextStreakMilestone(364)).toBe(365);
  });
  it('is null at and beyond 365', () => {
    expect(nextStreakMilestone(365)).toBeNull();
    expect(nextStreakMilestone(1000)).toBeNull();
  });
});

describe('streakMilestoneLine', () => {
  it('counts the days left', () => {
    expect(streakMilestoneLine(0)).toBe('עוד 3 ימים לרצף של 3');
    expect(streakMilestoneLine(4)).toBe('עוד 3 ימים לרצף של 7');
    expect(streakMilestoneLine(6)).toBe('עוד יום אחד לרצף של 7');
  });
  it('cheers from 365 on', () => {
    expect(streakMilestoneLine(365)).toBe('רצף של 365, כל הכבוד!');
    expect(streakMilestoneLine(400)).toBe('רצף של 400, כל הכבוד!');
  });
});
