import { lexicon } from '../content';
import { plannedSections } from '../levelSections';
import { countUnseenRejected, loadClientStats, syncNow as runSync, SyncTransportError, type SyncReport, type SyncTransport } from '../sync';
import { flushReports, setReportUser } from '../reports/runtime';
import { getRepo } from '../stores';
import { today } from './helpers';
import { reloadAfterSync } from './load';
import type { AppState } from './types';

/*
 * Everything the store does about syncing (ADR 0007 §3, plan WP A-11), behind the thin `SyncSlice` (./sync): the
 * module-level state (the transport, who the device syncs as, what is running) lives here, like `contentSync.ts`.
 *
 * Learning never waits for the network, and nothing here ever throws into the UI: a sync that cannot happen (no
 * transport, nobody signed in, offline, a server error) leaves the numbers on screen alone and only changes
 * `syncStatus`. The sync engine (`../sync`) does the protocol; this module decides WHEN, and refreshes the store when
 * the engine reports changes.
 *
 *   transport   injected by the app (`setSyncTransport`), null until then: `src/data` never imports features/account
 *   user        the account this device syncs as (`startSyncing` / `stopSyncing`); null = guest, expired or signed out
 *   generation  bumped whenever `user` changes: a sync that was started under an older one is cancelled (its answer is
 *               dropped, never applied), so a sign-out or a switch of account can never receive a late answer
 *
 * Every request names the account its events belong to (`user`, as of the start of that sync): the transport refuses to
 * send it when the device's session is another user's by then. `generation` is only bumped when the data layer is told
 * about an account change, which can be a moment after the API client already holds the new tokens, so the check cannot
 * live here alone (security review F15).
 *
 * Pacing: the Worker allows 10 syncs a minute per account and answers 429 with `Retry-After` beyond that, which a big
 * backlog (one call is up to 20 requests) can reach. That is not an error: the engine stops, `syncStatus` goes back to
 * `idle`, and one retry is scheduled after the `Retry-After`, where the sync continues with what is still unsynced. Other
 * triggers (a finished session, the app becoming active) do nothing in the meantime; the retry covers them.
 */

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade';
/** Why a sync runs; only `foreground` is throttled. `retry` is the runtime's own continuation after a 429. */
export type SyncReason = 'init' | 'sign-in' | 'session' | 'foreground' | 'network' | 'manual' | 'sign-out' | 'retry';

/** The app becoming active syncs at most this often. */
export const FOREGROUND_MIN_GAP_MS = 2 * 60 * 1000;
/** A finished session (or a settings change) syncs this long after the last one, so a burst becomes one request. */
export const SESSION_SYNC_DEBOUNCE_MS = 2_000;
/** After a 429 without a usable `Retry-After`: the Worker's window is a minute. */
export const RATE_LIMIT_DEFAULT_WAIT_MS = 60_000;
/** A `Retry-After` is clamped into this range: never a busy loop, never a sync parked for hours. */
export const RATE_LIMIT_MIN_WAIT_MS = 1_000;
export const RATE_LIMIT_MAX_WAIT_MS = 10 * 60_000;
/** Consecutive 429 continuations before the runtime stops scheduling and waits for the next trigger (500 events a minute: this is hours of backlog). */
export const MAX_RATE_LIMIT_RETRIES = 30;

type Api = {
  set(partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)): void;
  get(): AppState;
};
let api: Api | undefined;
const store = (): Api => {
  if (!api) throw new Error('the sync slice is not bound to the store');
  return api;
};
export function bindSync(bound: Api): void {
  api = bound;
}

type Running = Promise<SyncReport | undefined>;

const runtime = {
  transport: null as SyncTransport | null,
  /** The app's version, for the engine's kept unreadable events (set with the transport). */
  appVersion: undefined as string | undefined,
  user: null as string | null,
  generation: 0,
  /** Rejects the in-flight requests of every running sync when the generation changes. */
  cancelers: new Set<() => void>(),
  running: null as Running | null,
  followUp: null as Running | null,
  debounce: undefined as ReturnType<typeof setTimeout> | undefined,
  lastForegroundAt: undefined as number | undefined,
  /** The server said this app is too old: no more requests until the app is updated (restarted). */
  tooOld: false,
  /** The scheduled continuation after a 429, the number of them in a row, and when the server is expected to answer again (ms). */
  retryTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  retries: 0,
  blockedUntil: 0,
};

/** Test seam: forgets every module-level fact (the app never calls it). */
export function resetSyncRuntime(): void {
  setReportUser(null);
  if (runtime.debounce !== undefined) clearTimeout(runtime.debounce);
  if (runtime.retryTimer !== undefined) clearTimeout(runtime.retryTimer);
  Object.assign(runtime, {
    transport: null,
    appVersion: undefined,
    user: null,
    generation: 0,
    running: null,
    followUp: null,
    debounce: undefined,
    lastForegroundAt: undefined,
    tooOld: false,
    retryTimer: undefined,
    retries: 0,
    blockedUntil: 0,
  });
  runtime.cancelers.clear();
}

/**
 * The app's HTTP client for POST /v1/sync, or null to remove it. Injected so `src/data` never imports features/account.
 * `appVersion` (`expo.version`): pulled events this version cannot read are read again by the next one (engine `appVersion`).
 */
export function setSyncTransport(transport: SyncTransport | null, opts: { appVersion?: string } = {}): void {
  runtime.transport = transport;
  if (opts.appVersion !== undefined) runtime.appVersion = opts.appVersion;
  if (transport === null && runtime.user !== null) void cancelAndSettle().then(() => store().set({ syncStatus: 'off' }));
}

/** The account this device syncs as now, or null. */
export const syncingAs = (): string | null => runtime.user;

const canSync = (): boolean => runtime.transport !== null && runtime.user !== null && !runtime.tooOld;

function clearDebounce(): void {
  if (runtime.debounce !== undefined) clearTimeout(runtime.debounce);
  runtime.debounce = undefined;
}

/** Forgets the continuation after a 429 (a new account, a sign-out, or a sync that ended some other way). */
function clearRateLimit(): void {
  if (runtime.retryTimer !== undefined) clearTimeout(runtime.retryTimer);
  runtime.retryTimer = undefined;
  runtime.retries = 0;
  runtime.blockedUntil = 0;
}

/**
 * The server answered 429: no more requests until `afterMs` (its `Retry-After`) has passed, then one that continues the
 * sync. Replaces an earlier continuation. Gives up scheduling after MAX_RATE_LIMIT_RETRIES in a row (the next trigger
 * starts over).
 */
function scheduleRetry(afterMs: number | null | undefined): void {
  if (runtime.retryTimer !== undefined) clearTimeout(runtime.retryTimer);
  runtime.retryTimer = undefined;
  if (runtime.retries >= MAX_RATE_LIMIT_RETRIES) {
    runtime.retries = 0; // the next trigger gets a fresh budget
    runtime.blockedUntil = 0;
    return;
  }
  runtime.retries += 1;
  const wait = Math.min(RATE_LIMIT_MAX_WAIT_MS, Math.max(RATE_LIMIT_MIN_WAIT_MS, afterMs ?? RATE_LIMIT_DEFAULT_WAIT_MS));
  runtime.blockedUntil = Date.now() + wait;
  runtime.retryTimer = setTimeout(() => {
    runtime.retryTimer = undefined;
    void syncNow('retry');
  }, wait);
}

/** Cancels what is in flight (its answer is dropped) and waits for the local end of it, which is quick. Never rejects. */
async function cancelAndSettle(): Promise<void> {
  runtime.generation += 1;
  clearDebounce();
  clearRateLimit();
  for (const cancel of [...runtime.cancelers]) cancel();
  await Promise.all([runtime.running, runtime.followUp]);
}

/** From now on this device syncs as `userId` (the store of that account is active and owned by it). */
export function startSyncing(userId: string): void {
  runtime.user = userId;
  setReportUser(userId);
  runtime.generation += 1;
  clearRateLimit(); // the other account's pause is not this one's
  if (store().get().syncStatus === 'off') store().set({ syncStatus: 'idle' });
}

/** The device stops syncing (sign-out, expired session, deleted account). Waits until nothing of the old account is running. */
export async function stopSyncing(): Promise<void> {
  runtime.user = null;
  setReportUser(null);
  await cancelAndSettle();
  store().set({ syncStatus: 'off' });
}

/**
 * The transport of one sync: its request is dropped, as if the network failed, the moment `generation` is no longer `gen`,
 * and it names `user`, the account these events belong to, so the HTTP client can refuse it when the device's session is
 * someone else's by then.
 */
function guarded(transport: SyncTransport, gen: number, user: string): { transport: SyncTransport; release: () => void } {
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(new SyncTransportError('offline', 'cancelled'));
  });
  cancelled.catch(() => undefined); // a cancellation nobody awaits (the request never started) is not an unhandled rejection
  runtime.cancelers.add(cancel);
  return {
    release: () => runtime.cancelers.delete(cancel),
    transport: {
      sync: async (req) => {
        if (gen !== runtime.generation) throw new SyncTransportError('offline', 'cancelled');
        return Promise.race([transport.sync(req, { userId: user }), cancelled]);
      },
    },
  };
}

const statusOf = (report: SyncReport): SyncStatus => {
  switch (report.status) {
    case 'ok':
      return 'idle';
    case 'offline':
      return 'offline';
    case 'upgrade_required':
      return 'upgrade';
    case 'rate_limited':
      return 'idle'; // not a failure: the run was paced, and the runtime continues after the Retry-After
    default:
      return 'error'; // 'error', or 'unauthorized' after the client's own refresh: nothing the learner can do from here
  }
};

async function syncOnce(): Promise<SyncReport | undefined> {
  const { set, get } = store();
  const { transport, user } = runtime;
  if (transport === null || user === null || runtime.tooOld) return undefined;
  const gen = runtime.generation;
  const repo = getRepo();
  const stillOurs = () => gen === runtime.generation && repo === getRepo();
  const now = new Date();
  const wire = guarded(transport, gen, user);
  try {
    set({ syncStatus: 'syncing' });
    const clientStats = await loadClientStats(repo, get().steps, today(now), plannedSections());
    const report = await runSync({
      repo,
      transport: wire.transport,
      now,
      lexicon,
      clientStats,
      ...(runtime.appVersion !== undefined ? { appVersion: runtime.appVersion } : {}),
    });
    if (!stillOurs()) return report; // signed out, or another account: whatever happened is not for this store's numbers
    if (report.status === 'upgrade_required') runtime.tooOld = true;
    if (report.status === 'rate_limited') scheduleRetry(report.retryAfterMs);
    else clearRateLimit(); // anything else ends the pause (an answer of any kind means the server took a request)
    const [state, unsynced, rejected] = await Promise.all([
      repo.getSyncState(),
      report.complete ? Promise.resolve(0) : repo.listEvents({ unsyncedOnly: true }).then((e) => e.length),
      // Refused events are not "sent": the account screen says how many (audit DATA-04).
      report.rejected > 0 ? countUnseenRejected(repo) : Promise.resolve(get().rejectedCount),
    ]);
    if (!stillOurs()) return report;
    set({
      syncStatus: statusOf(report),
      lastSyncAt: state.lastSyncAt,
      unsyncedCount: unsynced,
      rejectedCount: rejected,
      ...(report.stats ? { lastSyncStats: report.stats } : {}),
    });
    if (report.changed) await reloadAfterSync(repo, store(), now, stillOurs);
    return report;
  } catch (e) {
    // Local trouble (the store could not be read): quiet, like any failed sync. Never the learner's problem, never a throw.
    console.warn('[sync] failed', e instanceof Error ? e.message : String(e));
    if (stillOurs()) set({ syncStatus: 'error' });
    return undefined;
  } finally {
    wire.release();
  }
}

/**
 * Syncs now, unless there is nothing to sync as (no transport, nobody signed in, an app that is too old). Serialized:
 * a call made while one runs waits for it and then runs, and all the calls that wait share ONE follow-up, so a burst
 * of triggers is at most two requests. A `foreground` call within `FOREGROUND_MIN_GAP_MS` of the last one does nothing.
 * Never rejects.
 */
export function syncNow(reason: SyncReason): Running {
  if (!canSync()) return Promise.resolve(undefined);
  // The server just said "not yet" (429): only the scheduled continuation and a learner's own request go through; the
  // rest would be refused again, and the continuation already covers what they wanted to send.
  // A sign-out that is about to remove the store is the learner's own request too (`flushUnsynced` paces it itself).
  if (reason !== 'retry' && reason !== 'manual' && reason !== 'sign-out' && Date.now() < runtime.blockedUntil) return Promise.resolve(undefined);
  if (reason === 'foreground') {
    const at = Date.now();
    if (runtime.lastForegroundAt !== undefined && at - runtime.lastForegroundAt < FOREGROUND_MIN_GAP_MS) return Promise.resolve(undefined);
    runtime.lastForegroundAt = at;
  }
  if (runtime.running === null) {
    const run: Running = syncOnce().finally(() => {
      if (runtime.running === run) runtime.running = null;
      void flushReports(); // problem reports waiting for a connection go out after every sync run (ADR 0011 §6)
    });
    runtime.running = run;
    return run;
  }
  runtime.followUp ??= runtime.running.then(() => {
    runtime.followUp = null;
    return syncNow(reason === 'foreground' ? 'manual' : reason); // the throttle was applied when this call was made
  });
  return runtime.followUp;
}

/** A finished session or a settings change: a sync in `SESSION_SYNC_DEBOUNCE_MS`, restarted by the next one. Does nothing when there is nothing to sync as. */
export function scheduleSync(): void {
  if (!canSync()) return;
  clearDebounce();
  runtime.debounce = setTimeout(() => {
    runtime.debounce = undefined;
    void syncNow('session');
  }, SESSION_SYNC_DEBOUNCE_MS);
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sends everything that is unsynced before the store goes away ("sign out and remove", audit DATA-02): syncs until the
 * server has it all, the deadline passes, or a sync cannot get further (offline, an error, nobody to sync as). A 429
 * waits out its `Retry-After` when that ends before the deadline; a backlog over one call's `maxRounds` takes another
 * call. Resolves with the number of events that are still unsynced (also stored as `unsyncedCount`): 0 means the
 * account has everything. Rejects only when the store cannot be read (the caller then treats it as not sent).
 */
export async function flushUnsynced(deadlineMs: number): Promise<number> {
  const end = Date.now() + deadlineMs;
  while (canSync() && Date.now() < end) {
    const report = await syncNow('sign-out');
    if (report === undefined || report.complete) break;
    if (report.status === 'rate_limited') {
      const wait = Math.max(RATE_LIMIT_MIN_WAIT_MS, report.retryAfterMs ?? RATE_LIMIT_DEFAULT_WAIT_MS);
      if (Date.now() + wait >= end) break;
      await pause(wait);
      continue;
    }
    if (report.status !== 'ok') break; // offline, an error, unauthorized: another try now would end the same
    if (report.accepted + report.rejected + report.pulled === 0) break; // a call that got nowhere: the next one would not either
  }
  const left = (await getRepo().listEvents({ unsyncedOnly: true })).length;
  store().set({ unsyncedCount: left });
  return left;
}

/** Resolves when no sync is running or queued (for tests, and callers that must not race one). Never rejects. */
export async function whenSyncIdle(): Promise<void> {
  while (runtime.running !== null || runtime.followUp !== null) await Promise.all([runtime.running, runtime.followUp]);
}
