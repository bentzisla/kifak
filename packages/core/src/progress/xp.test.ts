import { describe, expect, it } from 'vitest';

import { adaptiveGoalXp, checkpointXp, lessonXpV2, reviewXpV2 } from './xp';

describe('adaptiveGoalXp', () => {
  it('keeps the chosen goal without history', () => {
    expect(adaptiveGoalXp(10, [])).toBe(20);
    expect(adaptiveGoalXp(10, [0, 0, 30, 0])).toBe(20);
  });
  it('raises the goal toward what the learner does, up to double', () => {
    expect(adaptiveGoalXp(10, [30, 30, 0, 30])).toBe(35);
    expect(adaptiveGoalXp(10, [200, 200])).toBe(40);
  });
  it('lowers it for light days, down to half', () => {
    expect(adaptiveGoalXp(20, [10, 10, 10])).toBe(20);
    expect(adaptiveGoalXp(5, [10, 10])).toBe(10);
  });
});

describe('XP v2', () => {
  it('lessonXpV2: 10, +5 at 100%, +1 per first-try production exercise up to +5', () => {
    const table: [accuracy: number, production: number, xp: number][] = [
      [0, 0, 10],
      [0.5, 3, 13],
      [0.9, 5, 15],
      [0.9, 9, 15],
      [1, 0, 15],
      [1, 2, 17],
      [1, 5, 20],
      [1, 12, 20],
    ];
    for (const [accuracy, productionFirstTryCorrect, xp] of table) {
      expect(lessonXpV2({ accuracy, productionFirstTryCorrect, replayOfRecentPerfect: false }), `${accuracy}/${productionFirstTryCorrect}`).toBe(xp);
    }
  });

  it('lessonXpV2: a lesson with a hint is not paid the +5 for 100% (ADR 0020 §5)', () => {
    expect(lessonXpV2({ accuracy: 1, productionFirstTryCorrect: 2, hinted: true })).toBe(12);
    expect(lessonXpV2({ accuracy: 1, productionFirstTryCorrect: 2, hinted: false })).toBe(17);
    expect(lessonXpV2({ accuracy: 0.9, hinted: true })).toBe(10);
  });

  it('lessonXpV2: a replay of a recent perfect lesson earns exactly 2', () => {
    for (const [accuracy, production] of [[1, 5], [1, 0], [0.96, 3], [0, 0]] as const) {
      expect(lessonXpV2({ accuracy, productionFirstTryCorrect: production, replayOfRecentPerfect: true })).toBe(2);
    }
  });

  it('lessonXpV2: the optional inputs default to no production and no replay, and bad counts count as none', () => {
    expect(lessonXpV2({ accuracy: 1 })).toBe(15);
    expect(lessonXpV2({ accuracy: 0.5 })).toBe(10);
    expect(lessonXpV2({ accuracy: 0.5, productionFirstTryCorrect: -3 })).toBe(10);
    expect(lessonXpV2({ accuracy: 0.5, productionFirstTryCorrect: Number.NaN })).toBe(10);
    expect(lessonXpV2({ accuracy: 0.5, productionFirstTryCorrect: 2.9 })).toBe(12);
  });

  it('reviewXpV2: clamp(round(items x accuracy), 2, 20)', () => {
    const table: [itemsReviewed: number, accuracy: number, xp: number][] = [
      [0, 1, 2],
      [1, 1, 2],
      [3, 0.5, 2], // round(1.5) = 2
      [10, 0.8, 8],
      [10, 1, 10],
      [15, 0.9, 14], // round(13.5) = 14
      [20, 1, 20],
      [30, 1, 20],
      [40, 0.9, 20],
      [10, 0, 2],
    ];
    for (const [itemsReviewed, accuracy, xp] of table) expect(reviewXpV2({ itemsReviewed, accuracy }), `${itemsReviewed}x${accuracy}`).toBe(xp);
    expect(reviewXpV2({ itemsReviewed: Number.NaN, accuracy: 1 })).toBe(2);
  });

  it('checkpointXp: 15 for a pass, 5 for a fail', () => {
    expect(checkpointXp(true)).toBe(15);
    expect(checkpointXp(false)).toBe(5);
  });

  it('checkpointXp: an unassessed pass (nothing assessed) earns 5, an assessed one is unchanged', () => {
    expect(checkpointXp(true, false)).toBe(5);
    expect(checkpointXp(false, false)).toBe(5);
    expect(checkpointXp(true, true)).toBe(15);
    expect(checkpointXp(false, true)).toBe(5);
    expect(checkpointXp(true, undefined)).toBe(15);
  });
});
