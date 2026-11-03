import { describe, expect, it } from 'vitest';

import { showSyncHint } from './syncHintPolicy';

const base = { initialized: true, status: 'signed-out' as const, accountOwner: 'u1' };

describe('showSyncHint', () => {
  it('shows for a store that belonged to an account that is now signed out', () => {
    expect(showSyncHint(base)).toBe(true);
  });

  it('shows when the session expired', () => {
    expect(showSyncHint({ ...base, status: 'expired' })).toBe(true);
  });

  it('never shows to a guest who was never signed in', () => {
    expect(showSyncHint({ ...base, accountOwner: null })).toBe(false);
    expect(showSyncHint({ ...base, status: 'expired', accountOwner: null })).toBe(false);
  });

  it('hides while signed in, while signing in, and in a build without accounts', () => {
    expect(showSyncHint({ ...base, status: 'signed-in' })).toBe(false);
    expect(showSyncHint({ ...base, status: 'signing-in' })).toBe(false);
    expect(showSyncHint({ ...base, status: 'unavailable' })).toBe(false);
  });

  it('waits for the saved session to be read', () => {
    expect(showSyncHint({ ...base, initialized: false })).toBe(false);
  });
});
