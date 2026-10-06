import { lexicon } from '../content';
import { loadClientStats, syncNow as runSync, SyncTransportError, type SyncReport, type SyncTransport } from '../sync';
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
 */

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade';
/** Why a sync runs; only `foreground` is throttled. */
export type SyncReason = 'init' | 'sign-in' | 'session' | 'foreground' | 'network' | 'manual' | 'sign-out';

/** The app becoming active syncs at most this often. */
export const FOREGROUND_MIN_GAP_MS = 2 * 60 * 1000;
/** A finished session (or a settings change) syncs this long after the last one, so a burst becomes one request. */
export const SESSION_SYNC_DEBOUNCE_MS = 2_000;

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
};

/** Test seam: forgets every module-level fact (the app never calls it). */
export function resetSyncRuntime(): void {
  if (runtime.debounce !== undefined) clearTimeout(runtime.debounce);
  Object.assign(runtime, {
    transport: null,
    user: null,
    generation: 0,
    running: null,
    followUp: null,
    debounce: undefined,
    lastForegroundAt: undefined,
    tooOld: false,
  });
  runtime.cancelers.clear();
}

/** The app's HTTP client for POST /v1/sync, or null to remove it. Injected so `src/data` never imports features/account. */
export function setSyncTransport(transport: SyncTransport | null): void {
  runtime.transport = transport;
  if (transport === null && runtime.user !== null) void cancelAndSettle().then(() => store().set({ syncStatus: 'off' }));
}

/** The account this device syncs as now, or null. */
export const syncingAs = (): string | null => runtime.user;

const canSync = (): boolean => runtime.transport !== null && runtime.user !== null && !runtime.tooOld;

function clearDebounce(): void {
  if (runtime.debounce !== undefined) clearTimeout(runtime.debounce);
  runtime.debounce = undefined;
}

/** Cancels what is in flight (its answer is dropped) and waits for the local end of it, which is quick. Never rejects. */
async function cancelAndSettle(): Promise<void> {
  runtime.generation += 1;
  clearDebounce();
  for (const cancel of [...runtime.cancelers]) cancel();
  await Promise.all([runtime.running, runtime.followUp]);
}

/** From now on this device syncs as `userId` (the store of that account is active and owned by it). */
export function startSyncing(userId: string): void {
  runtime.user = userId;
  runtime.generation += 1;
  if (store().get().syncStatus === 'off') store().set({ syncStatus: 'idle' });
}

/** The device stops syncing (sign-out, expired session, deleted account). Waits until nothing of the old account is running. */
export async function stopSyncing(): Promise<void> {
  runtime.user = null;
  await cancelAndSettle();
  store().set({ syncStatus: 'off' });
}

/** The transport of one sync: its request is dropped, as if the network failed, the moment `generation` is no longer `gen`. */
function guarded(transport: SyncTransport, gen: number): { transport: SyncTransport; release: () => void } {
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
        return Promise.race([transport.sync(req), cancelled]);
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
  const wire = guarded(transport, gen);
  try {
    set({ syncStatus: 'syncing' });
    const clientStats = await loadClientStats(repo, get().steps, today(now));
    const report = await runSync({ repo, transport: wire.transport, now, lexicon, clientStats });
    if (!stillOurs()) return report; // signed out, or another account: whatever happened is not for this store's numbers
    if (report.status === 'upgrade_required') runtime.tooOld = true;
    const [state, unsynced] = await Promise.all([
      repo.getSyncState(),
      report.complete ? Promise.resolve(0) : repo.listEvents({ unsyncedOnly: true }).then((e) => e.length),
    ]);
    if (!stillOurs()) return report;
    set({
      syncStatus: statusOf(report),
      lastSyncAt: state.lastSyncAt,
      unsyncedCount: unsynced,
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
  if (reason === 'foreground') {
    const at = Date.now();
    if (runtime.lastForegroundAt !== undefined && at - runtime.lastForegroundAt < FOREGROUND_MIN_GAP_MS) return Promise.resolve(undefined);
    runtime.lastForegroundAt = at;
  }
  if (runtime.running === null) {
    const run: Running = syncOnce().finally(() => {
      if (runtime.running === run) runtime.running = null;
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

/** Resolves when no sync is running or queued (for tests, and callers that must not race one). Never rejects. */
export async function whenSyncIdle(): Promise<void> {
  while (runtime.running !== null || runtime.followUp !== null) await Promise.all([runtime.running, runtime.followUp]);
}
