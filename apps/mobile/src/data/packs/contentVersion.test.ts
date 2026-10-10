import { describe, expect, it } from 'vitest';

import { currentContentVersion, selectContentVersion, setAppliedContentVersion } from './contentVersion';

describe('selectContentVersion', () => {
  it('uses the downloaded packs version when they are in use', () => {
    expect(selectContentVersion({ bundled: 'aaaa1111', applied: 'bbbb2222' })).toBe('bbbb2222');
  });

  it('uses the bundled version without downloaded packs', () => {
    expect(selectContentVersion({ bundled: 'aaaa1111' })).toBe('aaaa1111');
    expect(selectContentVersion({ bundled: 'aaaa1111', applied: undefined })).toBe('aaaa1111');
    expect(selectContentVersion({ bundled: 'aaaa1111', applied: '' })).toBe('aaaa1111');
  });

  it('is undefined when neither is a usable string', () => {
    expect(selectContentVersion({})).toBeUndefined();
    expect(selectContentVersion({ bundled: 42, applied: null })).toBeUndefined();
  });
});

describe('currentContentVersion', () => {
  it('is the bundled manifest hash, then the applied one, then the bundled one again', () => {
    setAppliedContentVersion(undefined);
    const bundled = currentContentVersion();
    expect(bundled).toMatch(/^[A-Za-z0-9._:#/+=-]+$/);
    expect(bundled).not.toBe('0.1.0');
    setAppliedContentVersion('feedbeef12345678');
    expect(currentContentVersion()).toBe('feedbeef12345678');
    setAppliedContentVersion(undefined);
    expect(currentContentVersion()).toBe(bundled);
  });
});
