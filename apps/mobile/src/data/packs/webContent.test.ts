import { describe, expect, it } from 'vitest';

import type { FetchLike } from './webContent';
import { fetchWebUnits, unitsToFetch } from './webContent';

const entry = (file: string, size = 10) => ({ file, size, sha256: 'x'.repeat(64), audio: null });
const manifest = {
  schemaVersion: 7,
  order: ['u00', 'u01', 'u09', 'u10', 'u11'],
  units: {
    u00: entry('units/u00.aaaaaaaaaaaaaaaa.json'),
    u01: entry('units/u01.bbbbbbbbbbbbbbbb.json'),
    u09: entry('units/u09.cccccccccccccccc.json', 900),
    u10: entry('units/u10.dddddddddddddddd.json', 1000),
    u11: entry('units/u11.eeeeeeeeeeeeeeee.json', 1100),
  },
};
const pack = (id: string) => ({ packVersion: 1, unit: { id, lessonsData: [] } });

function fakeFetch(fail: Record<string, number> = {}) {
  const calls: string[] = [];
  const fn: FetchLike = async (url) => {
    calls.push(url);
    const id = /units\/(u\d+)\./.exec(url)?.[1] ?? '';
    if ((fail[id] ?? 0) > 0) {
      fail[id]!--;
      return { ok: false, status: 503, json: async () => ({}) };
    }
    return { ok: true, status: 200, json: async () => pack(id) };
  };
  return { fn, calls };
}

describe('the web app fetches the units it does not bundle', () => {
  it('asks for the manifest units the bundle lacks, in course order', () => {
    expect(unitsToFetch(manifest, ['u00', 'u01'])).toEqual(['u09', 'u10', 'u11']);
    expect(unitsToFetch(manifest, manifest.order)).toEqual([]);
  });

  it('fetches each hashed unit file from /content/ and reports their sizes', async () => {
    const { fn, calls } = fakeFetch();
    const { local, inventory } = await fetchWebUnits({ manifest, bundledUnitIds: ['u00', 'u01'], fetch: fn });
    expect(calls.sort()).toEqual(['/content/units/u09.cccccccccccccccc.json', '/content/units/u10.dddddddddddddddd.json', '/content/units/u11.eeeeeeeeeeeeeeee.json']);
    expect(local.units.map((u) => u.unit.id)).toEqual(['u09', 'u10', 'u11']);
    expect(local).toMatchObject({ schemaVersion: 7, applied: null, problems: [] });
    expect(inventory).toEqual({ u09: 900, u10: 1000, u11: 1100 });
  });

  it('fetches nothing when the bundle has every unit', async () => {
    const { fn, calls } = fakeFetch();
    const { local } = await fetchWebUnits({ manifest, bundledUnitIds: manifest.order, fetch: fn });
    expect(calls).toEqual([]);
    expect(local.units).toEqual([]);
  });

  it('tries a failed unit again, and leaves out one that keeps failing without losing the others', async () => {
    const { fn } = fakeFetch({ u09: 1, u10: 5 });
    const { local, inventory } = await fetchWebUnits({ manifest, bundledUnitIds: ['u00', 'u01'], fetch: fn });
    expect(local.units.map((u) => u.unit.id)).toEqual(['u09', 'u11']);
    expect(local.problems).toEqual(['unit u10: HTTP 503']);
    expect(Object.keys(inventory).sort()).toEqual(['u09', 'u11']);
  });

  it('counts a unit that does not answer in time as failed', async () => {
    const hang: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const { local } = await fetchWebUnits({ manifest, bundledUnitIds: ['u00', 'u01', 'u10', 'u11'], fetch: hang, timeoutMs: 5, attempts: 1 });
    expect(local.units).toEqual([]);
    expect(local.problems).toEqual(['unit u09: aborted']);
  });
});
