import { describe, expect, it } from 'vitest';

import { defaultNudgePrefs, parseNudgePrefs } from './deviceState';

describe('parseNudgePrefs', () => {
  it('reads what was saved', () => {
    expect(parseNudgePrefs(JSON.stringify({ nudgesEnabled: false, customNudgeUnlocked: true }))).toEqual({ nudgesEnabled: false, customNudgeUnlocked: true });
    expect(parseNudgePrefs(JSON.stringify({ nudgesEnabled: true, customNudgeUnlocked: false }))).toEqual({ nudgesEnabled: true, customNudgeUnlocked: false });
  });

  it('is on, and locked, by default', () => {
    expect(defaultNudgePrefs).toEqual({ nudgesEnabled: true, customNudgeUnlocked: false });
    expect(parseNudgePrefs(null)).toEqual(defaultNudgePrefs);
  });

  it('falls back to the defaults for anything unusable, field by field', () => {
    expect(parseNudgePrefs('not json')).toEqual(defaultNudgePrefs);
    expect(parseNudgePrefs('[1,2]')).toEqual(defaultNudgePrefs);
    expect(parseNudgePrefs(JSON.stringify({ nudgesEnabled: 'no', customNudgeUnlocked: 'yes' }))).toEqual(defaultNudgePrefs);
    expect(parseNudgePrefs(JSON.stringify({ nudgesEnabled: false }))).toEqual({ nudgesEnabled: false, customNudgeUnlocked: false });
  });
});
