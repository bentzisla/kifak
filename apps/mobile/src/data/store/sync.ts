import type { SyncReport } from '../sync';
import type { UserStats } from '@app/sync-protocol';
import type { StateCreator } from 'zustand';

import { claimStore, getAccountOwner, releaseStore } from '../accountOwner';
import { clearReports } from '../reports/runtime';
import { clearVoiceRecordings } from '../voice';
import { activateStore, activeStoreId, getRepo, PRIMARY_STORE, repoOfStore, storeIdOf, type StoreId } from '../stores';
import { publishStatus, resetContentSync } from './contentSync';
import { loadStoreState } from './load';
import {
  bindSync,
  currentSyncTransport,
  scheduleSync,
  startSyncing,
  stopSyncing,
  syncingAs,
  syncNow,
  type SyncReason,
  type SyncStatus,
} from './syncRuntime';
import type { AppState } from './types';

export { setSyncTransport } from './syncRuntime';
export type { SyncReason, SyncStatus } from './syncRuntime';

/**
 * Accounts and sync on the store (ADR 0007 §3). Which local store is active, and who owns it, is decided here:
 *
 *   guest            the active store (the primary one) has no owner; the learner plays and nothing is sent
 *   signed in as U   the active store is owned by U (`attachAccount`): sessions and settings are pushed, other devices' are pulled
 *   signed out       the owner stays (the store keeps its progress and the learner keeps playing), nothing is sent
 *
 * `attachAccount(U)`: a store with no owner, or U's, is claimed by U in place (a guest's events are pushed: the
 * guest-to-account merge). A store owned by someone else is left alone: U uses the primary store if that is U's, else a
 * store of its own (`arabic.<U>.db`), created if missing; its history comes from the first sync. The one exception: at a
 * new sign-in, an active store whose owner the server says was deleted from this device (`adoptOrphanedStore`) is
 * released first and claimed like a guest store. Every change of the
 * active store re-reads the whole store state (`loadStoreState`), without the app going back to its loading screen.
 */
export type SyncSlice = {
  syncStatus: SyncStatus;
  /** When the active store last exchanged events with the server (ISO), or null. */
  lastSyncAt: string | null;
  /** The server's numbers of the last answer (display only). */
  lastSyncStats: UserStats | undefined;
  /** The account the active store belongs to (kv `account_owner`), null for a guest store. */
  accountOwner: string | null;
  /** Events the server has not acknowledged yet; fresh after a sync and after `refreshUnsynced()`. */
  unsyncedCount: number;
  /**
   * The first sync after the learner signed in brought progress this device did not have (the account's other devices):
   * the screens say once that it was merged (`account.signIn.merged`), then call `clearAccountMerged()`.
   */
  accountMerged: boolean;

  /**
   * Syncs now (push what is unsynced, pull what other devices wrote, refresh the store when something changed). Does
   * nothing without a transport (`setSyncTransport`) or a signed-in account. Serialized; never rejects; a failure only
   * changes `syncStatus`. Resolves with the engine's report, or undefined when no sync ran.
   */
  syncNow(reason?: SyncReason): Promise<SyncReport | undefined>;
  /** A sync in 2 s (a burst of sessions or settings becomes one request). Called after every recorded session and settings change. */
  scheduleSync(): void;
  /** Re-counts `unsyncedCount` from the store. */
  refreshUnsynced(): Promise<void>;

  /**
   * The learner is signed in as `userId` (the tokens are stored): claims or switches the store as described above, then
   * syncs in the background. `newSession`: the learner has just signed in (the app start with the saved session leaves it
   * out), so the store also gets a new device id (see `claimStore`). Resolves when the store is ready; rejects when the
   * local store cannot be opened or claimed (the device then does not sync, and the next start tries again).
   */
  attachAccount(userId: string, opts?: { newSession?: boolean }): Promise<void>;
  /**
   * The learner signed out, or the session ended. Syncing stops and nothing of the old account's can still be applied.
   * Default (`removeLocal` false): the store stays as it is and the learner keeps playing. `removeLocal`: the store is
   * reset (with a new device id and no cursor) and, when it was an account store, the primary store becomes the active one again.
   */
  detachAccount(opts?: { removeLocal?: boolean }): Promise<void>;
  /**
   * The server deleted the account. Syncing stops. Default: the progress stays on this device as guest progress (the
   * store has no owner, every event unsynced again, so the next account that claims it receives it). `removeLocal`
   * resets the store like `detachAccount`.
   */
  accountDeleted(opts?: { removeLocal?: boolean }): Promise<void>;
  /** The session expired: syncing stops, the store keeps its owner and its progress (the learner signs in again). */
  suspendSync(): void;
  clearAccountMerged(): void;
};

/** Attach, detach and delete run one after the other, never interleaved. */
let accountOps: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = accountOps.then(task, task);
  accountOps = run.catch(() => undefined);
  return run;
}

/** The store `userId` uses on this device, given the active one (see `SyncSlice`). */
export async function chooseStoreFor(userId: string): Promise<StoreId> {
  const owner = await getAccountOwner(getRepo());
  if (owner === null || owner === userId) return activeStoreId();
  const primaryOwner = await getAccountOwner(repoOfStore(PRIMARY_STORE));
  return primaryOwner === userId ? PRIMARY_STORE : storeIdOf(userId);
}

/**
 * Just signed in as `userId`, and the active store belongs to another account: if the server says that account was
 * deleted while this store synced to it (its refresh token was already dead, so this device never heard), the store is
 * released (a guest store with every event unsynced) and `userId` claims it below, like after `account_deleted`.
 * Without an answer (offline, an older server, no transport) nothing changes: `userId` gets a store of its own.
 * Returns whether the store was released.
 */
async function adoptOrphanedStore(userId: string): Promise<boolean> {
  const transport = currentSyncTransport();
  if (!transport?.previousAccountDeleted) return false;
  const repo = getRepo();
  const owner = await getAccountOwner(repo);
  if (owner === null || owner === userId) return false;
  const { deviceId } = await repo.getSyncState();
  const deleted = await transport.previousAccountDeleted({ owner, deviceId }, { userId }).catch(() => false);
  if (!deleted || getRepo() !== repo || (await getAccountOwner(repo)) !== owner) return false;
  await releaseStore(repo);
  return true;
}

export const createSyncSlice: StateCreator<AppState, [], [], SyncSlice> = (set, get) => {
  bindSync({ set, get });

  /** Makes `id` the active store and replaces everything the store holds with what that store says. Undone when the new store cannot be read. */
  async function switchTo(id: StoreId): Promise<void> {
    const previous = activeStoreId();
    await activateStore(id);
    try {
      const patch = await loadStoreState(getRepo(), new Date());
      set({ ...patch, initError: undefined, contentKeep: {}, unsyncedCount: 0, lastSyncStats: undefined });
    } catch (e) {
      await activateStore(previous).catch(() => undefined);
      throw e;
    }
    resetContentSync();
    publishStatus();
    if (id !== previous) get().scheduleContentRefresh();
  }

  /** Deletes the active store's data (it starts over with a new device id) and shows the store the device falls back to: a fresh guest store. */
  async function resetActiveStore(): Promise<void> {
    await getRepo().resetAll();
    await clearVoiceRecordings(activeStoreId());
    if (activeStoreId() !== PRIMARY_STORE) {
      try {
        await switchTo(PRIMARY_STORE);
        return;
      } catch {
        console.warn('[store] could not go back to the primary store; staying on the emptied one');
      }
    }
    await switchTo(activeStoreId());
  }

  return {
    syncStatus: 'off',
    lastSyncAt: null,
    lastSyncStats: undefined,
    accountOwner: null,
    unsyncedCount: 0,
    accountMerged: false,

    syncNow: (reason = 'manual') => syncNow(reason),
    scheduleSync: () => scheduleSync(),

    async refreshUnsynced() {
      const n = (await getRepo().listEvents({ unsyncedOnly: true })).length;
      set({ unsyncedCount: n });
    },

    attachAccount: (userId, { newSession = false } = {}) =>
      serial(async () => {
        if (!newSession && syncingAs() === userId && get().accountOwner === userId) {
          void get().syncNow('sign-in');
          return;
        }
        await stopSyncing();
        if (newSession) await adoptOrphanedStore(userId);
        const target = await chooseStoreFor(userId);
        if (target !== activeStoreId()) await switchTo(target);
        await claimStore(getRepo(), userId, { renewDevice: newSession });
        set({ accountOwner: userId, accountMerged: false });
        startSyncing(userId);
        const first = get().syncNow('sign-in');
        // Just signed in, and the account had progress this device did not: say so once.
        if (newSession) {
          void first.then((report) => {
            if (report && report.pulled > 0 && syncingAs() === userId) set({ accountMerged: true });
          });
        }
      }),

    detachAccount: ({ removeLocal = false } = {}) =>
      serial(async () => {
        await stopSyncing();
        set({ accountMerged: false });
        await clearReports(); // unsent problem reports belong to the account that is gone (ADR 0011 §6)
        if (removeLocal) await resetActiveStore();
        else await get().refreshUnsynced();
      }),

    accountDeleted: ({ removeLocal = false } = {}) =>
      serial(async () => {
        await stopSyncing();
        set({ accountMerged: false });
        await clearReports();
        if (removeLocal) {
          await resetActiveStore();
          return;
        }
        await releaseStore(getRepo());
        set({ accountOwner: null, lastSyncAt: null, lastSyncStats: undefined });
        await get().refreshUnsynced();
      }),

    suspendSync() {
      void serial(() => stopSyncing());
    },

    clearAccountMerged() {
      if (get().accountMerged) set({ accountMerged: false });
    },
  };
};
