import { describe, expect, it } from 'vitest';

import { destinationAfterSignIn, destinationOnLeave, parseAccountEntry, safeReturnTo } from './navigation';

describe('destinationAfterSignIn', () => {
  it('goes to the place the sign-in was started for, else back to the path after the first lesson, else stays', () => {
    expect(destinationAfterSignIn({ from: 'invite', returnTo: '/add/ABCDEFGHJK' })).toBe('/add/ABCDEFGHJK');
    expect(destinationAfterSignIn({ from: 'first-lesson' })).toBe('/learn');
    expect(destinationAfterSignIn({ from: 'profile' })).toBeNull();
    expect(destinationAfterSignIn({ from: 'friends' })).toBeNull();
  });

  it('opens an invite remembered from earlier when there is nowhere of its own to go', () => {
    expect(destinationAfterSignIn({ from: 'profile' }, 'ABCDEFGHJK')).toBe('/add/ABCDEFGHJK');
    expect(destinationAfterSignIn({ from: 'friends' }, 'ABCDEFGHJK')).toBe('/add/ABCDEFGHJK');
    // The learner asked for the link: it comes before the one-time "back to the path" of the first lesson.
    expect(destinationAfterSignIn({ from: 'first-lesson' }, '23456789AB')).toBe('/add/23456789AB');
  });

  it('keeps the place the sign-in was started for, whatever was remembered', () => {
    expect(destinationAfterSignIn({ from: 'invite', returnTo: '/add/ABCDEFGHJK' }, '23456789AB')).toBe('/add/ABCDEFGHJK');
    expect(destinationAfterSignIn({ from: 'friends', returnTo: '/(tabs)/friends' }, '23456789AB')).toBe('/(tabs)/friends');
  });

  it('ignores an empty remembered code', () => {
    expect(destinationAfterSignIn({ from: 'profile' }, null)).toBeNull();
    expect(destinationAfterSignIn({ from: 'profile' }, undefined)).toBeNull();
    expect(destinationAfterSignIn({ from: 'profile' }, '')).toBeNull();
  });
});

describe('the rest of the account navigation (unchanged)', () => {
  it('only lets a link return to the closed list of places', () => {
    expect(safeReturnTo('/add/ABCDEFGHJK')).toBe('/add/ABCDEFGHJK');
    expect(safeReturnTo('/friends/add')).toBe('/friends/add');
    expect(safeReturnTo('https://evil.example/')).toBeUndefined();
    expect(safeReturnTo('/account/remove')).toBeUndefined();
  });

  it('reads the entry and where "back" goes', () => {
    expect(parseAccountEntry({ from: 'invite', returnTo: '/add/ABCDEFGHJK' })).toEqual({ from: 'invite', returnTo: '/add/ABCDEFGHJK' });
    expect(parseAccountEntry({ from: 'nonsense' })).toEqual({ from: 'profile' });
    expect(destinationOnLeave({ from: 'invite', returnTo: '/add/ABCDEFGHJK' })).toBe('/add/ABCDEFGHJK');
    expect(destinationOnLeave({ from: 'first-lesson' })).toBe('/learn');
    expect(destinationOnLeave({ from: 'profile' })).toBeNull();
  });
});
