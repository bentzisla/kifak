import { afterEach, describe, expect, it, vi } from 'vitest';

import { createRepo } from './repo.web';
import { fakeLocalStorage } from './testing/fakeLocalStorage';

/** A localStorage whose `setItem` throws like a full quota whenever `refuse(key, value)` says so. */
function quotaStorage() {
  const base = fakeLocalStorage();
  const state = { refuse: (_key: string, _value: string): boolean => false };
  const storage = new Proxy(base, {
    get: (target, prop) =>
      prop === 'setItem'
        ? (k: string, v: string) => {
            if (state.refuse(k, v)) throw new DOMException('quota', 'QuotaExceededError');
            target.setItem(k, v);
          }
        : Reflect.get(target, prop),
  });
  return { storage, state, base };
}

async function freshRepo(storage: Storage) {
  vi.stubGlobal('localStorage', storage);
  const repo = createRepo();
  await repo.resetAll(); // the memory fallback outlives repos
  return repo;
}

afterEach(() => vi.unstubAllGlobals());

describe('web repo: a full localStorage', () => {
  it('serves the newer in-memory value, not the stale stored one, after a failed write', async () => {
    const { storage, state, base } = quotaStorage();
    const repo = await freshRepo(storage);
    await repo.setKv('k', 'old');
    state.refuse = () => true;
    await repo.setKv('k', 'new');
    expect(await repo.getKv('k')).toBe('new');
    expect(base.getItem('arabic.kv.k')).toBe('"old"');

    // Storage works again: the next write reaches it and no stale memory copy shadows it.
    state.refuse = () => false;
    await repo.setKv('k', 'newer');
    expect(await repo.getKv('k')).toBe('newer');
    expect(base.getItem('arabic.kv.k')).toBe('"newer"');
    await repo.setKv('k', 'newest');
    expect(await repo.getKv('k')).toBe('newest');
  });

  it('commits a transaction all-or-nothing: a refused write leaves the stored state as it was', async () => {
    const { storage, state, base } = quotaStorage();
    const repo = await freshRepo(storage);
    await repo.setKv('a', '1');
    await repo.setKv('b', '1');

    state.refuse = (k, v) => k === 'arabic.kv.b' && v === '"2"'; // the second write of the commit is refused
    await repo.transaction(async () => {
      await repo.setKv('a', '2');
      await repo.setKv('b', '2');
    });

    // What a reload would find: the old, consistent state, not half a transaction.
    expect(base.getItem('arabic.kv.a')).toBe('"1"');
    expect(base.getItem('arabic.kv.b')).toBe('"1"');
    // The running session still sees the whole transaction.
    expect(await repo.getKv('a')).toBe('2');
    expect(await repo.getKv('b')).toBe('2');
  });

  it('a rolled-back transaction writes nothing', async () => {
    const { storage, base } = quotaStorage();
    const repo = await freshRepo(storage);
    await repo.setKv('a', '1');
    await expect(
      repo.transaction(async () => {
        await repo.setKv('a', '2');
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(base.getItem('arabic.kv.a')).toBe('"1"');
    expect(await repo.getKv('a')).toBe('1');
  });
});
