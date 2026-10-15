import { afterEach, describe, expect, it, vi } from 'vitest';

import { defineDeviceStateContract, defineEventLogContract, defineLessonProgressContract, idN, session } from './testing/eventLogContract';
import { createAccountRepo, createRepo } from './repo.web';

/** The parts of the DOM Storage API the repo uses; keys are enumerable like in a browser (`Object.keys(localStorage)`). */
function fakeLocalStorage(): Storage {
  const data: Record<string, string> = {};
  const methods = {
    getItem: (k: string) => (Object.hasOwn(data, k) ? data[k]! : null),
    setItem: (k: string, v: string) => void (data[k] = String(v)),
    removeItem: (k: string) => void delete data[k],
  };
  return new Proxy(data, {
    get: (target, prop: string) => (prop in methods ? methods[prop as keyof typeof methods] : target[prop]),
    ownKeys: (target) => Reflect.ownKeys(target),
    getOwnPropertyDescriptor: (target, prop) => Reflect.getOwnPropertyDescriptor(target, prop),
  }) as unknown as Storage;
}

afterEach(() => vi.unstubAllGlobals());

/** An empty repo on the given storage: `undefined` = no localStorage at all, so the in-memory fallback is used. */
async function freshRepo(storage: Storage | undefined) {
  vi.stubGlobal('localStorage', storage);
  const repo = createRepo();
  await repo.resetAll(); // the memory fallback outlives repos
  return repo;
}

defineEventLogContract('web repo on localStorage', () => freshRepo(fakeLocalStorage()));
defineEventLogContract('web repo on the memory fallback', () => freshRepo(undefined));
defineDeviceStateContract('web repo on localStorage', () => freshRepo(fakeLocalStorage()));
defineDeviceStateContract('web repo on the memory fallback', () => freshRepo(undefined));
defineLessonProgressContract('web repo on localStorage', () => freshRepo(fakeLocalStorage()));
defineLessonProgressContract('web repo on the memory fallback', () => freshRepo(undefined));

describe('web repo: appendEvents is one read and one write', () => {
  it('touches localStorage once for the whole batch', async () => {
    const base = fakeLocalStorage();
    let reads = 0;
    let writes = 0;
    const storage = new Proxy(base, {
      get: (target, prop) =>
        prop === 'getItem'
          ? (k: string) => (reads++, target.getItem(k))
          : prop === 'setItem'
            ? (k: string, v: string) => (writes++, target.setItem(k, v))
            : Reflect.get(target, prop),
    });
    const repo = await freshRepo(storage);
    reads = 0;
    writes = 0;

    await repo.appendEvents(Array.from({ length: 50 }, (_, i) => session(i + 1, `2026-10-05T08:${String(i).padStart(2, '0')}:00.000Z`)));

    expect({ reads, writes }).toEqual({ reads: 1, writes: 1 });
    expect(await repo.countEvents()).toBe(50);
  });
});

describe('web repo: transaction covers every kind of write, not only the event log', () => {
  it('undoes xp, streak, path, cards and lesson progress when fn throws', async () => {
    const repo = await freshRepo(fakeLocalStorage());
    await repo.appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-04' });

    await expect(
      repo.transaction(async () => {
        await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
        await repo.setStreak({ current: 3, longest: 3, lastDay: '2026-10-05' });
        await repo.setPath({ nextIndex: 4, includeSection0: true });
        await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 1, now: new Date('2026-10-05T08:00:00Z') });
        expect(await repo.totalXp()).toBe(15); // reads see the open transaction's writes
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await repo.totalXp()).toBe(5);
    expect(await repo.getStreak()).toEqual({ current: 0, longest: 0, lastDay: null });
    expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: true });
    expect(await repo.getLessonProgress()).toEqual([]);
  });

  it('applies all of them when fn succeeds', async () => {
    const repo = await freshRepo(fakeLocalStorage());
    await repo.transaction(async () => {
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
      await repo.setPath({ nextIndex: 4, includeSection0: true });
    });
    expect(await repo.totalXp()).toBe(10);
    expect((await repo.getPath()).nextIndex).toBe(4);
  });

  it('writes straight through outside a transaction', async () => {
    const storage = fakeLocalStorage();
    const repo = await freshRepo(storage);
    await repo.setPath({ nextIndex: 2, includeSection0: true });
    expect(JSON.parse(storage.getItem('arabic.path')!)).toEqual({ nextIndex: 2, includeSection0: true });
  });
});

describe('web repo: the challenge pref and the key/value store', () => {
  it('prefs saved before the challenge pref existed read as adaptive, and the pref round-trips', async () => {
    const storage = fakeLocalStorage();
    const repo = await freshRepo(storage);
    storage.setItem('arabic.prefs', JSON.stringify({ name: 'Dana', onboarded: true })); // what an older build wrote

    expect((await repo.loadPrefs()).challenge).toBe('adaptive');
    await repo.savePrefs({ ...(await repo.loadPrefs()), challenge: 'gentle' });
    expect((await repo.loadPrefs()).challenge).toBe('gentle');
    expect((await repo.loadPrefs()).name).toBe('Dana');

    storage.setItem('arabic.prefs', JSON.stringify({ challenge: 'brutal' })); // not a mode: the default, as in the SQLite repo
    expect((await repo.loadPrefs()).challenge).toBe('adaptive');
  });

  it('keeps kv values in localStorage under their own keys, so a reload finds them', async () => {
    const storage = fakeLocalStorage();
    const repo = await freshRepo(storage);
    await repo.setKv('latency_history', '[1,2]');

    expect(await createRepo().getKv('latency_history')).toBe('[1,2]'); // a second repo over the same storage
    expect(storage.getItem('arabic.kv.latency_history')).toBe(JSON.stringify('[1,2]'));
  });
});

describe('web repo: resetAll', () => {
  it('deletes events, completed steps, cursor and progress, and starts over with a new device id', async () => {
    for (const storage of [fakeLocalStorage(), undefined]) {
      const repo = await freshRepo(storage);
      const { deviceId } = await repo.getSyncState();
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
      await repo.setSyncState({ cursor: 'c1', lastSyncAt: '2026-10-05T08:00:00.000Z' });
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
      await repo.setKv('challenge_state', '{}');

      await repo.resetAll();

      expect(await repo.getKv('challenge_state')).toBeNull();
      expect(await repo.countEvents()).toBe(0);
      expect((await repo.getCompletedSteps()).size).toBe(0);
      expect(await repo.totalXp()).toBe(0);
      const after = await repo.getSyncState();
      expect(after).toEqual({ deviceId: expect.any(String), cursor: null, lastSyncAt: null });
      expect(after.deviceId).not.toBe(deviceId);
      expect(await repo.getSyncState()).toEqual(after); // and it stays
    }
  });
});

describe('web repo: account stores (arabic.<storeKey>.)', () => {
  const KEY = '0199c3a0-1111-7000-8000-000000000001';

  it('keeps the primary store and an account store apart, in localStorage and in the memory fallback', async () => {
    for (const storage of [fakeLocalStorage(), undefined]) {
      vi.stubGlobal('localStorage', storage);
      const primary = createRepo();
      const account = createAccountRepo(KEY);
      await primary.resetAll();
      await account.resetAll();

      await primary.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await primary.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
      await primary.setKv('k', 'primary');
      await account.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
      await account.setKv('k', 'account');

      expect((await primary.listEvents()).map((e) => e.id)).toEqual([idN(1)]);
      expect((await account.listEvents()).map((e) => e.id)).toEqual([idN(2)]);
      expect(await primary.totalXp()).toBe(10);
      expect(await account.totalXp()).toBe(0);
      expect(await primary.getKv('k')).toBe('primary');
      expect(await account.getKv('k')).toBe('account');
      expect((await primary.getSyncState()).deviceId).not.toBe((await account.getSyncState()).deviceId);
      if (storage) {
        expect(storage.getItem(`arabic.${KEY}.events`)).not.toBeNull();
        expect(storage.getItem('arabic.events')).not.toBeNull();
      }
    }
  });

  it('resetAll of the primary store leaves an account store and unrelated keys alone, and the other way round', async () => {
    const storage = fakeLocalStorage();
    vi.stubGlobal('localStorage', storage);
    const primary = createRepo();
    const account = createAccountRepo(KEY);
    storage.setItem('account.auth.tokens', 'secret'); // the account module's own keys
    storage.setItem('device.active_store', 'primary');
    await primary.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await primary.setKv('k', 'p');
    await account.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
    await account.setKv('k', 'a');
    const accountDevice = (await account.getSyncState()).deviceId;
    const primaryDevice = (await primary.getSyncState()).deviceId;

    await primary.resetAll();

    expect(await primary.countEvents()).toBe(0);
    expect(await primary.getKv('k')).toBeNull();
    expect((await account.listEvents()).map((e) => e.id)).toEqual([idN(2)]);
    expect(await account.getKv('k')).toBe('a');
    expect(storage.getItem('account.auth.tokens')).toBe('secret');
    expect(storage.getItem('device.active_store')).toBe('primary');

    await primary.appendEvent(session(3, '2026-10-05T10:00:00.000Z'));
    await account.resetAll();

    expect(await account.countEvents()).toBe(0);
    expect((await account.getSyncState()).deviceId).not.toBe(accountDevice); // a reset starts a new log, so a new device id
    expect((await primary.listEvents()).map((e) => e.id)).toEqual([idN(3)]);
    expect((await primary.getSyncState()).deviceId).not.toBe(primaryDevice); // the first reset renewed the primary's id
    // No two stores ever share a device id, before or after any reset.
    expect(new Set([primaryDevice, accountDevice, (await primary.getSyncState()).deviceId, (await account.getSyncState()).deviceId]).size).toBe(4);
  });

  it('runs a transaction of one store without touching the other', async () => {
    vi.stubGlobal('localStorage', fakeLocalStorage());
    const primary = createRepo();
    const account = createAccountRepo(KEY);
    await primary.resetAll();
    await account.resetAll();

    await expect(
      account.transaction(async () => {
        await account.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
        await primary.appendEvent(session(2, '2026-10-05T09:00:00.000Z')); // not part of the account's transaction
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(await account.countEvents()).toBe(0);
    expect(await primary.countEvents()).toBe(1);
  });

  it('refuses a store key that could name another store or key', () => {
    for (const bad of ['', 'a.b', 'A', 'x y', '../x', 'kv.prefs']) expect(() => createAccountRepo(bad)).toThrow(RangeError);
  });
});
