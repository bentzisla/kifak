import { afterEach, describe, expect, it, vi } from 'vitest';

import manifestJson from '../../../../../generated/packs/manifest.json';
import { bundledUnitIds } from '../content';
import { contentDownloadsEnabled, localClipUri, removeUnit, updatePacks } from './store.web';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('the web content store', () => {
  it('fetches exactly the units the bundle leaves out, from the hashed files of its own build', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      const id = /units\/([^.]+)\./.exec(url)?.[1];
      return { ok: true, status: 200, json: async () => ({ packVersion: 1, unit: { id, lessonsData: [] } }) };
    });
    const { loadLocalPacks, contentInventory } = await import('./store.web');
    const local = await loadLocalPacks();
    const m = manifestJson as { order: string[]; units: Record<string, { file: string }> };
    const expected = m.order.filter((id) => !bundledUnitIds.includes(id));
    expect(urls.sort()).toEqual(expected.map((id) => `/content/${m.units[id]!.file}`).sort());
    expect(local).toMatchObject({ applied: null, problems: [] });
    expect(local.core).toBeUndefined();
    expect(local.clipKeys.size).toBe(0);
    expect(Object.keys(await contentInventory()).sort()).toEqual([...expected].sort());
  });

  it('never downloads', async () => {
    expect(await updatePacks({ unitIds: ['u01'] })).toMatchObject({ status: 'skipped', error: 'disabled', downloaded: [], units: [], removed: 0 });
  });

  it('has no downloaded clips, so audio falls through to the bundled ones', () => {
    expect(localClipUri('0123456789abcdef')).toBeUndefined();
  });

  it('has downloading disabled and nothing to remove', async () => {
    expect(contentDownloadsEnabled()).toBe(false);
    expect(await removeUnit('u01')).toBe(false);
  });
});
