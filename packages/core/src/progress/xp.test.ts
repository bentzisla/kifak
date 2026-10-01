import { describe, expect, it } from 'vitest';

import { adaptiveGoalXp } from './xp';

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
