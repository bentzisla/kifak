import type { AndroidRelease } from '@app/sync-protocol';
import { describe, expect, it, vi } from 'vitest';

import { fetchLatestRelease, megabytes, parseSnooze, SNOOZE_MS, updateToOffer } from './offer';

const release: AndroidRelease = {
  version: '1.9.90',
  versionCode: 10990,
  apk: '/v1/app/android/kifak-1.9.90.apk',
  sizeBytes: 104_900_000,
  sha256: 'c'.repeat(64),
  publishedAt: '2026-10-31T12:00:00.000Z',
};
const NOW = Date.parse('2026-10-31T13:00:00.000Z');

describe('updateToOffer', () => {
  it('offers only a strictly newer build', () => {
    expect(updateToOffer('1.9.89', release, null, NOW)).toBe(release);
    expect(updateToOffer('1.9.90', release, null, NOW)).toBeNull();
    expect(updateToOffer('1.9.91', release, null, NOW)).toBeNull();
    expect(updateToOffer('1.9.89', null, null, NOW)).toBeNull();
    expect(updateToOffer('garbage', release, null, NOW)).toBeNull();
  });

  it('waits after "later" for that version, then offers it again', () => {
    const snooze = { versionCode: 10990, atMs: NOW - 1000 };
    expect(updateToOffer('1.9.89', release, snooze, NOW)).toBeNull();
    expect(updateToOffer('1.9.89', release, snooze, snooze.atMs + SNOOZE_MS)).toBe(release);
  });

  it('a "later" for an older version does not hold back a newer one', () => {
    expect(updateToOffer('1.9.89', release, { versionCode: 10989, atMs: NOW }, NOW)).toBe(release);
  });
});

describe('parseSnooze', () => {
  it('reads what was stored and ignores anything else', () => {
    expect(parseSnooze(JSON.stringify({ versionCode: 10990, atMs: 5 }))).toEqual({ versionCode: 10990, atMs: 5 });
    expect(parseSnooze(null)).toBeNull();
    expect(parseSnooze('{')).toBeNull();
    expect(parseSnooze('{"versionCode":"x","atMs":1}')).toBeNull();
  });
});

describe('fetchLatestRelease', () => {
  const answer = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it('reads the descriptor from the update channel', async () => {
    const f = answer(200, release);
    expect(await fetchLatestRelease('https://api.example', f)).toEqual(release);
    expect(f).toHaveBeenCalledWith('https://api.example/v1/app/android/latest', expect.anything());
  });

  it('is null when nothing is published, the reply is bad, the network fails or there is no backend', async () => {
    expect(await fetchLatestRelease('https://api.example', answer(404, { error: { code: 'no_release' } }))).toBeNull();
    expect(await fetchLatestRelease('https://api.example', answer(200, { ...release, versionCode: 1 }))).toBeNull();
    expect(await fetchLatestRelease('https://api.example', vi.fn(async () => { throw new TypeError('offline'); }) as unknown as typeof fetch)).toBeNull();
    const f = answer(200, release);
    expect(await fetchLatestRelease('', f)).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
});

it('megabytes', () => expect(megabytes(104_900_000)).toBe('105 MB'));
