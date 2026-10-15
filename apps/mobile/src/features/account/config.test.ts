import { describe, expect, it } from 'vitest';

import { accountConfigured, normalizeBaseUrl, readAccountConfig } from './config';
import { destinationAfterSignIn, destinationOnLeave, parseAccountEntry, safeReturnTo } from './navigation';

describe('readAccountConfig / accountConfigured', () => {
  const full = { apiBaseUrl: 'https://arabic-api.example.workers.dev/', googleWebClientId: 'web.apps.googleusercontent.com', googleIosClientId: 'ios.apps.googleusercontent.com' };

  it('is off in a build without a backend or client ids (the shipped app.json): exactly the app of today', () => {
    for (const os of ['android', 'ios', 'web']) {
      expect(accountConfigured(readAccountConfig({ apiBaseUrl: '', googleWebClientId: '', googleIosClientId: '' }, os)), os).toBe(false);
      expect(accountConfigured(readAccountConfig(undefined, os)), os).toBe(false);
      expect(accountConfigured(readAccountConfig({}, os)), os).toBe(false);
    }
  });

  it('native needs the API origin and the Web client id; iOS also needs the iOS client id', () => {
    expect(accountConfigured(readAccountConfig(full, 'android'))).toBe(true);
    expect(accountConfigured(readAccountConfig({ ...full, googleIosClientId: '' }, 'android'))).toBe(true);
    expect(accountConfigured(readAccountConfig(full, 'ios'))).toBe(true);
    expect(accountConfigured(readAccountConfig({ ...full, googleIosClientId: '' }, 'ios'))).toBe(false);
    expect(accountConfigured(readAccountConfig({ ...full, apiBaseUrl: '' }, 'android'))).toBe(false);
    expect(accountConfigured(readAccountConfig({ ...full, googleWebClientId: '  ' }, 'android'))).toBe(false);
  });

  it('web uses the same origin (no base URL) and needs only the Web client id', () => {
    const web = readAccountConfig({ ...full, apiBaseUrl: '' }, 'web');
    expect(web.baseUrl).toBe('');
    expect(accountConfigured(web)).toBe(true);
    expect(readAccountConfig(full, 'web').baseUrl).toBe(''); // whatever app.json says, the web app calls its own origin
  });

  it('normalizes the API origin and ignores junk', () => {
    expect(normalizeBaseUrl('https://a.example.com/')).toBe('https://a.example.com');
    expect(normalizeBaseUrl('  http://localhost:8787/v1 ')).toBe('http://localhost:8787');
    for (const bad of ['', '   ', 'a.example.com', 'ftp://a.example.com', 5, null, undefined, {}]) expect(normalizeBaseUrl(bad), String(bad)).toBe('');
  });
});

describe('account route parameters', () => {
  it('only follows returnTo values from the closed list', () => {
    for (const ok of ['/add/AbC123', '/add/a_b-c', '/friends/add', '/(tabs)/friends']) expect(safeReturnTo(ok), ok).toBe(ok);
    for (const bad of ['https://evil.example.com', '//evil.example.com', '/add/', '/add/a/b', '/add/<script>', '/learn', '/friends/add/', '/account', '', 5, undefined, '/add/' + 'x'.repeat(65)]) {
      expect(safeReturnTo(bad), String(bad)).toBeUndefined();
    }
  });

  it('parses from and returnTo, falling back to profile, and ignores anything else', () => {
    expect(parseAccountEntry({ from: 'first-lesson' })).toEqual({ from: 'first-lesson' });
    expect(parseAccountEntry({ from: 'invite', returnTo: '/add/abc' })).toEqual({ from: 'invite', returnTo: '/add/abc' });
    expect(parseAccountEntry({ from: 'profile', section: 'privacy' })).toEqual({ from: 'profile' }); // privacy is on /friends/settings
    expect(parseAccountEntry({ from: 'nonsense', returnTo: 'https://x.y' })).toEqual({ from: 'profile' });
    expect(parseAccountEntry({})).toEqual({ from: 'profile' });
    expect(parseAccountEntry({ from: ['friends', 'profile'] })).toEqual({ from: 'friends' });
  });

  it('knows where to go after sign-in and when leaving', () => {
    expect(destinationAfterSignIn({ from: 'first-lesson' })).toBe('/learn');
    expect(destinationAfterSignIn({ from: 'invite', returnTo: '/add/abc' })).toBe('/add/abc');
    expect(destinationAfterSignIn({ from: 'profile' })).toBeNull();
    expect(destinationOnLeave({ from: 'first-lesson' })).toBe('/learn');
    expect(destinationOnLeave({ from: 'friends', returnTo: '/(tabs)/friends' })).toBe('/(tabs)/friends');
    expect(destinationOnLeave({ from: 'profile' })).toBeNull();
  });
});
