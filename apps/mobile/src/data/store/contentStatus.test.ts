import { describe, expect, it } from 'vitest';

import { deriveContentStatus, type ContentStatusInput } from './contentStatus';

const base: ContentStatusInput = {
  unitIds: ['u01', 'u02', 'u03', 'u04', 'u05', 'u06', 'u07'],
  bundled: new Set(['u01', 'u02']),
  inventory: {},
  downloading: new Set(),
  queued: new Map(),
  failed: new Map(),
  removed: new Set(),
};

describe('deriveContentStatus', () => {
  it('has an entry for every unit, in course order', () => {
    expect(Object.keys(deriveContentStatus(base))).toEqual(base.unitIds);
  });

  it('bundled units are bundled, the rest are missing', () => {
    const status = deriveContentStatus(base);
    expect(status.u01).toEqual({ state: 'bundled' });
    expect(status.u03).toEqual({ state: 'missing' });
  });

  it('a downloaded unit carries its size; a newer download of a bundled unit keeps it bundled and carries the size', () => {
    const status = deriveContentStatus({ ...base, inventory: { u03: 3_200_000, u02: 900 } });
    expect(status.u03).toEqual({ state: 'downloaded', bytes: 3_200_000 });
    expect(status.u02).toEqual({ state: 'bundled', bytes: 900 });
  });

  it('only a unit that is not on the device can be downloading, queued or failed', () => {
    const status = deriveContentStatus({
      ...base,
      inventory: { u04: 10 },
      downloading: new Set(['u01', 'u03', 'u04']),
      queued: new Map([['u02', 'wifi'], ['u04', 'wifi'], ['u05', 'network']]),
      failed: new Map([['u06', 'verify'], ['u05', 'server']]),
    });
    expect(status.u01).toEqual({ state: 'bundled' });
    expect(status.u02).toEqual({ state: 'bundled' });
    expect(status.u03).toEqual({ state: 'downloading' });
    expect(status.u04).toEqual({ state: 'downloaded', bytes: 10 });
    expect(status.u05).toEqual({ state: 'failed', reason: 'server' }); // a failure is newer news than a wait
    expect(status.u06).toEqual({ state: 'failed', reason: 'verify' });
  });

  it('queued carries its reason', () => {
    const status = deriveContentStatus({ ...base, queued: new Map([['u03', 'turn'], ['u04', 'wifi'], ['u05', 'network']]) });
    expect([status.u03, status.u04, status.u05]).toEqual([
      { state: 'queued', reason: 'turn' },
      { state: 'queued', reason: 'wifi' },
      { state: 'queued', reason: 'network' },
    ]);
  });

  it('once the server is known, a unit it has no pack for is unpublished, and a removed one says so', () => {
    const status = deriveContentStatus({ ...base, serverUnits: new Set(['u01', 'u02', 'u03', 'u04']), removed: new Set(['u04', 'u06']) });
    expect(status.u03).toEqual({ state: 'missing' });
    expect(status.u04).toEqual({ state: 'missing', reason: 'removed' });
    expect(status.u05).toEqual({ state: 'missing', reason: 'unpublished' });
    expect(status.u06).toEqual({ state: 'missing', reason: 'unpublished' });
  });
});
