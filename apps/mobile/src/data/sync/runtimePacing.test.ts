import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { idN, session } from '../testing/eventLogContract';
import { useAppStore } from '../store';
import {
  MAX_RATE_LIMIT_RETRIES,
  RATE_LIMIT_DEFAULT_WAIT_MS,
  RATE_LIMIT_MAX_WAIT_MS,
  RATE_LIMIT_MIN_WAIT_MS,
  resetSyncRuntime,
  setSyncTransport,
  whenSyncIdle,
} from '../store/syncRuntime';
import { configureStores, getRepo } from '../stores';
import { fakeLocalStorage } from '../testing/fakeLocalStorage';
import { FakeServer } from '../testing/fakeServer';
import { SyncTransportError, type SyncContext, type SyncTransport } from './transport';

/*
 * What the store's sync runtime does about the two things the Worker and the account client can say to a sync that the
 * engine alone cannot answer, on the real web repo (a fresh fake localStorage per test) and against fake servers:
 *
 *  - 429 (the Worker allows 10 syncs a minute per account): the status stays non-error, the sync continues after the
 *    Retry-After, and nothing else hammers the server meanwhile (plan: sync pacing);
 *  - whose events a request carries: every request names the account it syncs as, and a transport that sees another
 *    session by then refuses it, so the old store's events never go out with the new token (security review F15).
 */

const U = '0199c3a0-aaaa-7000-8000-00000000000a';
const V = '0199c3a0-bbbb-7000-8000-00000000000b';

const store = () => useAppStore.getState();

/** One fake server per account; the transport of "whoever is signed in", like the real client with its tokens. */
class Accounts {
  readonly servers = new Map<string, FakeServer>();
  signedInAs: string | null = null;
  server(user: string): FakeServer {
    let s = this.servers.get(user);
    if (!s) this.servers.set(user, (s = new FakeServer()));
    return s;
  }
  /** Held back until it resolves when set: the request is "in the air" (waiting for the network or a token refresh). */
  gate: Promise<void> | null = null;
  /** Called when a request reaches the transport, before the gate. */
  onRequest: (() => void) | null = null;
  /** What the client does: send with the current session's token, but refuse a request that was made for someone else. */
  readonly transport: SyncTransport = {
    sync: async (req, ctx?: SyncContext) => {
      this.onRequest?.();
      if (this.gate) await this.gate;
      if (this.signedInAs === null) throw new SyncTransportError('unauthorized');
      if (ctx?.userId !== undefined && ctx.userId !== this.signedInAs) throw new SyncTransportError('unauthorized');
      return this.server(this.signedInAs).sync(req, ctx);
    },
  };
}

let accounts: Accounts;

async function startApp(): Promise<void> {
  configureStores();
  resetSyncRuntime();
  useAppStore.setState({ ready: false, syncStatus: 'off', lastSyncAt: null, lastSyncStats: undefined, accountOwner: null, unsyncedCount: 0 });
  setSyncTransport(accounts.transport);
  await store().init();
}

async function signIn(user: string): Promise<void> {
  accounts.signedInAs = user;
  await store().attachAccount(user, { newSession: true });
  await whenSyncIdle();
}

/** `count` finished sessions the store holds as the learner's own guest progress, oldest first. */
async function playSessions(count: number, idBase = 5000): Promise<void> {
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.UTC(2026, 9, 5, 8, 0, idBase - 5000 + i)).toISOString(); // one second apart: the log's order is the id's
    await getRepo().appendEvent(session(idBase + i, at, { stepId: undefined, completedStep: false, xp: 10 }));
  }
}

beforeEach(async () => {
  // `Date` too: the runtime stamps "no requests until" with it, and the tests move time with the timers.
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-10-14T09:00:00.000Z'));
  vi.stubGlobal('localStorage', fakeLocalStorage());
  accounts = new Accounts();
  await startApp();
});

afterEach(() => {
  resetSyncRuntime();
  configureStores();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a 429 from the sync endpoint', () => {
  it('is not an error: the status goes back to idle, the rest waits for the Retry-After, and then it goes on by itself', async () => {
    await playSessions(230);
    const server = accounts.server(U);
    server.rateLimit(2, 5_000); // two requests of 50 events a "minute", then 429

    await signIn(U);

    // The first sync pushed 100 events in 2 requests, was refused on the third, and stopped there.
    expect(server.requests).toHaveLength(3);
    expect(server.stored).toHaveLength(100);
    expect(store().syncStatus).toBe('idle');
    expect(store().unsyncedCount).toBe(130);

    // Nothing else goes out while the server says "not yet": a finished session, the app coming forward, a network blip.
    store().scheduleSync();
    await vi.advanceTimersByTimeAsync(2_000);
    await store().syncNow('foreground');
    await store().syncNow('network');
    expect(server.requests).toHaveLength(3);

    // The continuation comes at the Retry-After and not a moment before.
    await vi.advanceTimersByTimeAsync(2_998);
    expect(server.requests).toHaveLength(3);
    server.newWindow(); // the server's minute is over
    await vi.advanceTimersByTimeAsync(2);
    await whenSyncIdle();
    expect(server.requests).toHaveLength(6); // two more requests of 50, refused on the third again
    expect(server.stored).toHaveLength(200);
    expect(store().syncStatus).toBe('idle');
    expect(store().unsyncedCount).toBe(30);

    // And once more: this time the backlog is done and nothing is scheduled any more.
    server.newWindow();
    await vi.advanceTimersByTimeAsync(5_000);
    await whenSyncIdle();
    expect(server.stored.map((s) => s.id)).toEqual(Array.from({ length: 230 }, (_, i) => idN(5000 + i)));
    expect(store().syncStatus).toBe('idle');
    expect(store().unsyncedCount).toBe(0);
    const total = server.requests.length;
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(server.requests).toHaveLength(total);
  });

  it.each(['manual', 'sign-out'] as const)('lets the learner\'s own request (%s) through while it waits, and goes on from there', async (reason) => {
    await playSessions(130);
    const server = accounts.server(U);
    server.rateLimit(2, 30_000);
    await signIn(U);
    expect(server.requests).toHaveLength(3);

    server.newWindow();
    const report = await store().syncNow(reason); // 'sign-out': "remove from this device" must send first (DATA-02)

    expect(report).toMatchObject({ status: 'ok', complete: true, accepted: 30 });
    expect(store().unsyncedCount).toBe(0);
    // Nothing is left to continue: the timer set by the first 429 ends in a sync with nothing to send.
    await vi.advanceTimersByTimeAsync(30_000);
    await whenSyncIdle();
    expect(store().syncStatus).toBe('idle');
  });

  it.each<[string, number | null, number]>([
    ['uses a minute when the server does not say how long', null, RATE_LIMIT_DEFAULT_WAIT_MS],
    ['never busy-loops on a Retry-After of 0', 0, RATE_LIMIT_MIN_WAIT_MS],
    ['never parks the sync for hours', 3 * 60 * 60_000, RATE_LIMIT_MAX_WAIT_MS],
    ['follows the server within the bounds', 90_000, 90_000],
  ])('%s', async (_name, retryAfterMs, expected) => {
    expect(RATE_LIMIT_DEFAULT_WAIT_MS).toBe(60_000);
    await playSessions(60);
    const server = accounts.server(U);
    server.rateLimit(1, retryAfterMs);
    await signIn(U);
    expect(server.requests).toHaveLength(2); // 50 sent, then refused

    server.newWindow();
    await vi.advanceTimersByTimeAsync(expected - 1);
    expect(server.requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await whenSyncIdle();
    expect(server.requests).toHaveLength(3); // the continuation
    expect(store().unsyncedCount).toBe(0);
  });

  it('stops scheduling after a long run of refusals, and the next trigger starts over', async () => {
    await playSessions(60);
    const server = accounts.server(U);
    server.rateLimit(0, 1_000); // refuses everything
    await signIn(U);
    expect(server.requests).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_000 * (MAX_RATE_LIMIT_RETRIES + 5));
    await whenSyncIdle();
    // The first request plus one per continuation, and then nothing is scheduled any more.
    expect(server.requests).toHaveLength(1 + MAX_RATE_LIMIT_RETRIES);
    expect(store().syncStatus).toBe('idle');

    server.newWindow();
    server.rateLimit(10, 1_000);
    const report = await store().syncNow('network');
    expect(report).toMatchObject({ status: 'ok', accepted: 60 });
  });

  it('is forgotten with the account: a sign-out stops the continuation, and the next account starts clean', async () => {
    await playSessions(130);
    const server = accounts.server(U);
    server.rateLimit(2, 5_000);
    await signIn(U);
    expect(server.requests).toHaveLength(3);

    accounts.signedInAs = null;
    await store().detachAccount();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(server.requests).toHaveLength(3); // the timer is gone

    await signIn(V); // another account: its own store, its own server, no pause
    expect(accounts.server(V).requests.length).toBeGreaterThan(0);
    expect(store().syncStatus).toBe('idle');
  });

  it('does not touch the other errors: a 5xx is still an error and schedules nothing', async () => {
    await playSessions(10);
    const server = accounts.server(U);
    server.failNext(new SyncTransportError('error'));
    await signIn(U);
    expect(store().syncStatus).toBe('error');
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(server.requests).toHaveLength(1);
  });
});

describe('whose events a request carries (security review F15)', () => {
  it('names the account the store syncs as on every request', async () => {
    await playSessions(3);
    await signIn(U);
    const server = accounts.server(U);
    expect(server.requests.length).toBeGreaterThan(0);
    expect(server.contexts.every((c) => c?.userId === U)).toBe(true);
  });

  it('never sends the old store\'s events with the new account\'s token when the session changes under a sync that is in the air', async () => {
    await playSessions(5);
    accounts.signedInAs = U;
    await store().attachAccount(U, { newSession: true });
    await whenSyncIdle();
    expect(accounts.server(U).stored).toHaveLength(5);

    // More progress of U's, and a sync of it starts: the request is "in the air" (waiting on the network or a refresh).
    await playSessions(4, 6000);
    let release!: () => void;
    accounts.gate = new Promise<void>((resolve) => (release = resolve));
    const inTheAir = new Promise<void>((resolve) => (accounts.onRequest = resolve));
    const syncing = store().syncNow('manual');
    await inTheAir;

    // U's session ends and the learner signs in as V in the client; the data layer has not been told yet.
    accounts.signedInAs = V;
    release();
    const report = await syncing;

    expect(report?.status).toBe('unauthorized'); // refused by the transport: U's events are not V's
    expect(accounts.server(V).requests).toHaveLength(0); // nothing of U's store reached V's account
    expect(accounts.server(U).stored).toHaveLength(5); // and nothing reached U's either: the new token is not U's
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toHaveLength(4); // still unsynced, still U's
    expect(store().syncStatus).toBe('error'); // an ordinary failed sync: quiet, retried by the next trigger
  });

  it('after the data layer has caught up, the new account syncs as itself with its own store', async () => {
    await playSessions(2);
    await signIn(U);
    await playSessions(2, 6000);

    accounts.signedInAs = null;
    await store().detachAccount();
    await signIn(V);

    const forV = accounts.server(V);
    expect(forV.contexts.length).toBeGreaterThan(0);
    expect(forV.contexts.every((c) => c?.userId === V)).toBe(true);
    // V got its own store (U owns the primary one): nothing of U's is in V's account.
    expect(forV.stored).toEqual([]);
  });
});
