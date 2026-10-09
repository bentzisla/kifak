import { describe, expect, it } from 'vitest';

import { nudgeState } from './nudgeRules';

const TODAY = '2026-10-14';
const friend = (over: Partial<{ mutual: boolean; lastActiveDay: string | null }> = {}) => ({ id: 'f1', mutual: true, lastActiveDay: '2026-10-13' as string | null, ...over });

describe('nudgeState', () => {
  it('is "can" for a mutual friend who has not studied today', () => {
    expect(nudgeState(friend(), TODAY, {})).toBe('can');
    expect(nudgeState(friend({ lastActiveDay: null }), TODAY, {})).toBe('can');
  });

  it('is "studied" once the friend was active today', () => {
    expect(nudgeState(friend({ lastActiveDay: TODAY }), TODAY, {})).toBe('studied');
  });

  it("is \"sent\" only when the mark is today's", () => {
    expect(nudgeState(friend(), TODAY, { f1: TODAY })).toBe('sent');
    expect(nudgeState(friend(), TODAY, { f1: '2026-10-13' })).toBe('can');
    expect(nudgeState(friend(), TODAY, { other: TODAY })).toBe('can');
  });

  it('shows nothing, not even a hint, for anyone who is not a mutual friend', () => {
    expect(nudgeState(friend({ mutual: false }), TODAY, {})).toBe('none');
    expect(nudgeState({ id: 'f1', lastActiveDay: null }, TODAY, {})).toBe('none');
    expect(nudgeState(null, TODAY, {})).toBe('none');
    expect(nudgeState(friend({ mutual: false, lastActiveDay: TODAY }), TODAY, {})).toBe('none');
  });
});
