import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ACCOUNT_OWNER_KEY, claimStore, getAccountOwner, releaseStore, StoreOwnedByAnotherAccount } from './accountOwner';
import { idN, session } from './testing/eventLogContract';
import { activateStore, activeStoreId, configureStores, getRepo, repoOfStore, restoreActiveStore, type StoreDeps } from './stores';
import { parseStoreId, PRIMARY_STORE, storeIdOf, storeKeyOf, storeKeyOfId } from './storeKey';
import { fakeLocalStorage } from './testing/fakeLocalStorage';
import type { ProgressRepo } from './types';

const U = '0199c3a0-aaaa-7000-8000-00000000000a';
const V = '0199c3a0-bbbb-7000-8000-00000000000b';

let storage: Storage;
beforeEach(() => {
  storage = fakeLocalStorage();
  vi.stubGlobal('localStorage', storage);
  configureStores();
});
afterEach(() => {
  vi.unstubAllGlobals();
  configureStores();
});

describe('store keys', () => {
  it('uses a user id (a UUID) as it is', () => {
    expect(storeKeyOf(U)).toBe(U);
    expect(storeIdOf(U)).toBe(`user:${U}`);
    expect(storeKeyOfId(storeIdOf(U))).toBe(U);
    expect(storeKeyOfId(PRIMARY_STORE)).toBeNull();
  });

  it('turns anything else into a safe, distinct key (no dot, slash, space or upper case; long enough never to be a store name)', () => {
    const odd = ['', 'A.b/c d', '../../etc', 'kv', 'דנה', 'a'.repeat(500)];
    const keys = odd.map(storeKeyOf);
    for (const key of keys) expect(key).toMatch(/^[0-9a-z-]{8,}$/);
    expect(new Set(keys).size).toBe(odd.length);
    expect(storeKeyOf('דנה')).toBe(storeKeyOf('דנה'));
  });

  it('reads a pointer value back, and anything unreadable is the primary store', () => {
    expect(parseStoreId(`user:${U}`)).toBe(`user:${U}`);
    expect(parseStoreId(`  user:${U}\n`)).toBe(`user:${U}`);
    for (const bad of [null, undefined, '', 'primary', 'user:', 'user:A.b', 'user:../x', 'garbage', 'user:short']) expect(parseStoreId(bad)).toBe(PRIMARY_STORE);
  });
});

describe('the active store', () => {
  it('is the primary store until the pointer says otherwise, and getRepo is the active store', async () => {
    expect(activeStoreId()).toBe(PRIMARY_STORE);
    expect(getRepo()).toBe(repoOfStore(PRIMARY_STORE));
    expect(await restoreActiveStore()).toBe(PRIMARY_STORE);
  });

  it('opens each store once: the same repo every time, and a different one per store', () => {
    expect(repoOfStore(PRIMARY_STORE)).toBe(repoOfStore(PRIMARY_STORE));
    expect(repoOfStore(storeIdOf(U))).toBe(repoOfStore(storeIdOf(U)));
    expect(repoOfStore(storeIdOf(U))).not.toBe(repoOfStore(storeIdOf(V)));
    expect(repoOfStore(storeIdOf(U))).not.toBe(repoOfStore(PRIMARY_STORE));
  });

  it('activateStore records the pointer, switches getRepo, and survives a restart', async () => {
    await repoOfStore(storeIdOf(U)).appendEvent(session(1, '2026-10-05T08:00:00.000Z'));

    await activateStore(storeIdOf(U));

    expect(activeStoreId()).toBe(storeIdOf(U));
    expect(await getRepo().countEvents()).toBe(1);
    expect(storage.getItem('device.active_store')).toBe(`user:${U}`);

    configureStores(); // a restart: nothing in memory, the same storage
    expect(activeStoreId()).toBe(PRIMARY_STORE);
    expect(await restoreActiveStore()).toBe(storeIdOf(U));
    expect(activeStoreId()).toBe(storeIdOf(U));
    expect((await getRepo().listEvents()).map((e) => e.id)).toEqual([idN(1)]);

    await activateStore(PRIMARY_STORE);
    configureStores();
    expect(await restoreActiveStore()).toBe(PRIMARY_STORE);
    expect(storage.getItem('device.active_store')).toBe('primary');
  });

  it('switches nothing when the pointer cannot be written, so a restart never opens another store than the one in use', async () => {
    const pointer: StoreDeps['pointer'] = { read: async () => null, write: async () => Promise.reject(new Error('disk full')) };
    configureStores({ pointer });

    await expect(activateStore(storeIdOf(U))).rejects.toThrow('disk full');

    expect(activeStoreId()).toBe(PRIMARY_STORE);
  });

  it('falls back to the primary store when the pointer is unreadable or names a store that cannot be opened', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    configureStores({ pointer: { read: async () => Promise.reject(new Error('unreadable')), write: async () => {} } });
    expect(await restoreActiveStore()).toBe(PRIMARY_STORE);

    configureStores({
      pointer: { read: async () => `user:${U}`, write: async () => {} },
      createAccount: () => {
        throw new Error('cannot open');
      },
    });
    expect(await restoreActiveStore()).toBe(PRIMARY_STORE);
    expect(activeStoreId()).toBe(PRIMARY_STORE);
    warn.mockRestore();
  });

  it('does not touch the pointer when the store is already the active one', async () => {
    const write = vi.fn(async () => {});
    configureStores({ pointer: { read: async () => null, write } });
    await activateStore(PRIMARY_STORE);
    expect(write).not.toHaveBeenCalled();
  });
});

describe('who owns a store', () => {
  let repo: ProgressRepo;
  beforeEach(() => {
    repo = repoOfStore(PRIMARY_STORE);
  });

  it('is nobody (a guest store) until an account claims it', async () => {
    expect(await getAccountOwner(repo)).toBeNull();
    await repo.setKv(ACCOUNT_OWNER_KEY, '');
    expect(await getAccountOwner(repo)).toBeNull();
  });

  it('claiming a guest store makes the account the owner and every event unsynced, with a new device id, in one transaction', async () => {
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
    await repo.markSynced([idN(1)]); // e.g. left over from an account that no longer exists
    await repo.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T10:00:00.000Z' });
    const before = await repo.getSyncState();

    await claimStore(repo, U);

    expect(await getAccountOwner(repo)).toBe(U);
    expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(1), idN(2)]);
    const after = await repo.getSyncState();
    expect(after).toEqual({ deviceId: expect.any(String), cursor: null, lastSyncAt: null });
    expect(after.deviceId).not.toBe(before.deviceId);
  });

  it('is undone entirely when it fails half way', async () => {
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.markSynced([idN(1)]);
    const before = await repo.getSyncState();
    const original = repo.renewDeviceId;
    repo.renewDeviceId = async () => {
      throw new Error('disk full');
    };

    await expect(claimStore(repo, U)).rejects.toThrow('disk full');
    repo.renewDeviceId = original;

    expect(await getAccountOwner(repo)).toBeNull();
    expect(await repo.listEvents({ unsyncedOnly: true })).toEqual([]);
    expect(await repo.getSyncState()).toEqual(before);
  });

  it('claiming it again as the same account changes nothing, unless the learner has just signed in (then a new device id)', async () => {
    await claimStore(repo, U);
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.markSynced([idN(1)]);
    await repo.setSyncState({ cursor: 'c9' });
    const before = await repo.getSyncState();

    await claimStore(repo, U);
    expect(await repo.getSyncState()).toEqual(before);
    expect(await repo.listEvents({ unsyncedOnly: true })).toEqual([]);

    await claimStore(repo, U, { renewDevice: true });
    const after = await repo.getSyncState();
    expect(after.deviceId).not.toBe(before.deviceId);
    expect(after.cursor).toBeNull();
    expect(await repo.listEvents({ unsyncedOnly: true })).toEqual([]); // what the server has is still synced
    expect(await getAccountOwner(repo)).toBe(U);
  });

  it('refuses a store that belongs to another account, and leaves it as it was', async () => {
    await claimStore(repo, U);
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.markSynced([idN(1)]);
    const before = await repo.getSyncState();

    await expect(claimStore(repo, V, { renewDevice: true })).rejects.toThrow(StoreOwnedByAnotherAccount);

    expect(await getAccountOwner(repo)).toBe(U);
    expect(await repo.getSyncState()).toEqual(before);
    expect(await repo.listEvents({ unsyncedOnly: true })).toEqual([]);
  });

  it('releasing a store keeps the progress as guest progress that the next account will receive', async () => {
    await claimStore(repo, U);
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.markSynced([idN(1)]);
    await repo.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T10:00:00.000Z' });

    await releaseStore(repo);

    expect(await getAccountOwner(repo)).toBeNull();
    expect(await repo.countEvents()).toBe(1);
    expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(1)]);
    expect(await repo.getSyncState()).toMatchObject({ cursor: null, lastSyncAt: null });
    await claimStore(repo, V); // a guest store again: anyone can claim it
    expect(await getAccountOwner(repo)).toBe(V);
  });

  it('resetAll makes the store a guest store again (the owner lives in the key/value table)', async () => {
    await claimStore(repo, U);
    await repo.resetAll();
    expect(await getAccountOwner(repo)).toBeNull();
  });
});
