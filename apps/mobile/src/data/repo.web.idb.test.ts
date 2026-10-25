import { afterEach, describe, expect, it, vi } from 'vitest';

import { defineDeviceStateContract, defineEventLogContract, defineLessonProgressContract, session } from './testing/eventLogContract';
import { fakeLocalStorage } from './testing/fakeLocalStorage';
import { configureWebKv, createAccountRepo, createRepo, flushWebKv } from './repo.web';
import { memoryKvBackend } from './webKv';

/*
 * The web repo over IndexedDB (audit #30), here an in-memory `KvBackend`. A "reload" is `configureWebKv` with the same
 * backend: the storages are forgotten and the next repo reads the backend again.
 */

afterEach(() => {
  configureWebKv(null);
  vi.unstubAllGlobals();
});

function fresh(ls: Storage | undefined = fakeLocalStorage()) {
  vi.stubGlobal('localStorage', ls);
  const backend = memoryKvBackend();
  configureWebKv(backend);
  return { backend, repo: createRepo() };
}

defineEventLogContract('web repo on IndexedDB', () => fresh().repo);
defineDeviceStateContract('web repo on IndexedDB', () => fresh().repo);
defineLessonProgressContract('web repo on IndexedDB', () => fresh().repo);

describe('web repo on IndexedDB', () => {
  it('keeps its data across a reload, and a transaction reaches the backend whole', async () => {
    const { backend, repo } = fresh();
    await repo.transaction(async () => {
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
    });
    await flushWebKv();
    expect([...backend.data.keys()].sort()).toEqual(['arabic.events', 'arabic.xp']);

    configureWebKv(backend);
    const again = createRepo();
    expect(await again.countEvents()).toBe(1);
    expect(await again.totalXp()).toBe(10);
  });

  it("moves an older build's localStorage data into IndexedDB on the first start, and removes it from localStorage", async () => {
    const ls = fakeLocalStorage();
    ls.setItem('arabic.xp', JSON.stringify([{ amount: 7, source: 'lesson', localDay: '2026-10-01' }]));
    ls.setItem('arabic.other-app-key', 'x'); // not the store's
    const { backend, repo } = fresh(ls);
    expect(await repo.totalXp()).toBe(7);
    await flushWebKv();
    expect(backend.data.get('arabic.xp')).toContain('"amount":7');
    expect(ls.getItem('arabic.xp')).toBeNull();
    expect(ls.getItem('arabic.other-app-key')).toBe('x');
  });

  it('when IndexedDB refuses a write the value goes to localStorage, and the next start moves it back', async () => {
    const ls = fakeLocalStorage();
    const { backend, repo } = fresh(ls);
    await repo.appendXp({ amount: 3, source: 'lesson', localDay: '2026-10-05' });
    await flushWebKv();
    backend.failing = true;
    await repo.appendXp({ amount: 4, source: 'lesson', localDay: '2026-10-05' });
    await flushWebKv();
    expect(await repo.totalXp()).toBe(7); // the session goes on from memory
    expect(ls.getItem('arabic.xp')).toContain('"amount":4');

    backend.failing = false;
    configureWebKv(backend);
    const again = createRepo();
    expect(await again.totalXp()).toBe(7);
    await flushWebKv();
    expect(backend.data.get('arabic.xp')).toContain('"amount":4');
    expect(ls.getItem('arabic.xp')).toBeNull();
  });

  it('an unreadable IndexedDB still starts, from localStorage', async () => {
    const ls = fakeLocalStorage();
    ls.setItem('arabic.xp', JSON.stringify([{ amount: 2, source: 'lesson', localDay: '2026-10-01' }]));
    vi.stubGlobal('localStorage', ls);
    const backend = memoryKvBackend();
    backend.failing = true;
    configureWebKv(backend);
    expect(await createRepo().totalXp()).toBe(2);
  });

  it("resetAll of the primary store leaves an account store's data alone", async () => {
    const { backend, repo } = fresh();
    const account = createAccountRepo('acc-1');
    await repo.appendXp({ amount: 1, source: 'lesson', localDay: '2026-10-05' });
    await account.appendXp({ amount: 9, source: 'lesson', localDay: '2026-10-05' });
    await repo.resetAll();
    await flushWebKv();
    expect(await repo.totalXp()).toBe(0);
    expect(backend.data.get('arabic.acc-1.xp')).toContain('"amount":9');
    configureWebKv(backend);
    expect(await createAccountRepo('acc-1').totalXp()).toBe(9);
    expect(await createRepo().totalXp()).toBe(0);
  });
});
