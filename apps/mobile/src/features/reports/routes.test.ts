import { describe, expect, it } from 'vitest';

import { createRouteTracker, isSettingsRoute } from './routes';

describe('isSettingsRoute', () => {
  it('is true for the profile tab and the settings screens', () => {
    expect(isSettingsRoute('/profile')).toBe(true);
    expect(isSettingsRoute('/settings/storage')).toBe(true);
  });

  it('is false for everything else', () => {
    for (const p of ['/', '/learn', '/practice', '/friends', '/lesson/u01.l1', '/account', '/profiles-of-friends']) expect(isSettingsRoute(p)).toBe(false);
  });
});

describe('createRouteTracker', () => {
  it('keeps the last route that was not settings', () => {
    const t = createRouteTracker();
    t.track('/learn');
    t.track('/practice');
    t.track('/profile');
    t.track('/settings/storage');
    expect(t.current()).toBe('/settings/storage');
    expect(t.lastOutsideSettings()).toBe('/practice');
  });

  it('falls back to the current route when nothing else was seen', () => {
    const t = createRouteTracker();
    t.track('/profile');
    expect(t.lastOutsideSettings()).toBe('/profile');
  });
});
