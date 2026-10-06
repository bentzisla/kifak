import { describe, expect, it } from 'vitest';

import { AFTER_SIGN_IN_KEY, consumeAuthHandoff, HANDOFF_KEY, rememberAfterSignIn, takeAfterSignIn } from './handoff';
import { authResponse } from './testing/fakes';

function sessionStorageFake(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
  };
}

describe('consumeAuthHandoff', () => {
  it('returns the sign-in result the redirect left behind, and deletes it', () => {
    const auth = authResponse(3);
    const s = sessionStorageFake({ [HANDOFF_KEY]: JSON.stringify(auth) });
    expect(consumeAuthHandoff(s)).toEqual(auth);
    expect(s.map.has(HANDOFF_KEY)).toBe(false);
    expect(consumeAuthHandoff(s)).toBeNull(); // a reload does not sign in twice
  });

  it('is null when there is nothing, or no storage at all', () => {
    expect(consumeAuthHandoff(sessionStorageFake())).toBeNull();
    expect(consumeAuthHandoff(undefined)).toBeNull();
    expect(consumeAuthHandoff(null)).toBeNull();
  });

  it('deletes a value it cannot use, so a bad copy does not linger', () => {
    for (const raw of ['not json', '{}', JSON.stringify({ accessToken: 'a' }), JSON.stringify({ ...authResponse(1), accessTokenExpiresAt: 'tomorrow' }), 'null', '[]']) {
      const s = sessionStorageFake({ [HANDOFF_KEY]: raw });
      expect(consumeAuthHandoff(s), raw).toBeNull();
      expect(s.map.has(HANDOFF_KEY), raw).toBe(false);
    }
  });

  it('never throws when storage does', () => {
    expect(
      consumeAuthHandoff({
        getItem: () => {
          throw new Error('SecurityError');
        },
        removeItem: () => undefined,
      }),
    ).toBeNull();
  });

  it('removes the stored copy before it parses it', () => {
    const removed: string[] = [];
    const auth = authResponse(2);
    const result = consumeAuthHandoff({
      getItem: () => JSON.stringify(auth),
      removeItem: (k) => {
        removed.push(k);
      },
    });
    expect(result).toEqual(auth);
    expect(removed).toEqual([HANDOFF_KEY]);
  });
});

describe('where the learner goes after the web redirect comes back', () => {
  const store = () => {
    const map = new Map<string, string>();
    return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) };
  };

  it('remembers from and returnTo, returns them once, and forgets them', () => {
    const s = store();
    rememberAfterSignIn(s, { from: 'invite', returnTo: '/add/abc123' });
    expect(takeAfterSignIn(s)).toEqual({ from: 'invite', returnTo: '/add/abc123' });
    expect(takeAfterSignIn(s)).toBeNull();
  });

  it('re-checks the closed list of destinations when it reads them back', () => {
    const s = store();
    s.setItem(AFTER_SIGN_IN_KEY, JSON.stringify({ from: 'invite', returnTo: 'https://evil.example.com' }));
    expect(takeAfterSignIn(s)).toEqual({ from: 'invite' });
    s.setItem(AFTER_SIGN_IN_KEY, 'not json');
    expect(takeAfterSignIn(s)).toBeNull();
    expect(s.map.has(AFTER_SIGN_IN_KEY)).toBe(false);
  });

  it('never throws on blocked storage', () => {
    const blocked = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
      removeItem: () => undefined,
    };
    expect(() => rememberAfterSignIn(blocked, { from: 'profile' })).not.toThrow();
    expect(takeAfterSignIn(blocked)).toBeNull();
    expect(takeAfterSignIn(undefined)).toBeNull();
  });
});
