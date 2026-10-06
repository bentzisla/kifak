import { describe, expect, it } from 'vitest';

import { contentDownloadsEnabled, contentInventory, localClipUri, loadLocalPacks, removeUnit, updatePacks } from './store.web';

describe('the web content store is a no-op', () => {
  it('has nothing downloaded', async () => {
    const local = await loadLocalPacks();
    expect(local).toMatchObject({ units: [], applied: null, problems: [] });
    expect(local.core).toBeUndefined();
    expect(local.clipKeys.size).toBe(0);
  });

  it('never downloads', async () => {
    expect(await updatePacks({ unitIds: ['u01'] })).toMatchObject({ status: 'skipped', error: 'disabled', downloaded: [], units: [], removed: 0 });
  });

  it('has no downloaded clips, so audio falls through to the bundled ones', () => {
    expect(localClipUri('0123456789abcdef')).toBeUndefined();
  });

  it('has downloading disabled, nothing on disk and nothing to remove', async () => {
    expect(contentDownloadsEnabled()).toBe(false);
    expect(await contentInventory()).toEqual({});
    expect(await removeUnit('u01')).toBe(false);
  });
});
