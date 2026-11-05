import { derivePath, keepPlan, pathWithAbsentUnits, type KeepEntry, type KeepReason, type StepId } from '@app/core';

import { buildPath, bundledUnitIds, courseUnitIds } from '../content';
import { refreshContentInBackground, removeContentUnit } from '../packs/boot';
import { downloadGate, type Connection } from '../packs/connection';
import { getConnection } from '../packs/network';
import { contentDownloadsEnabled, contentInventory } from '../packs/store';
import { loadPathState } from '../persist';
import type { ProgressRepo } from '../repo';
import { deriveContentStatus, type UnitContentStatus } from './contentStatus';
import { getRepo } from './helpers';
import type { AppState } from './types';

/*
 * Everything the store does about downloaded content (ADR 0007 §4, docs/screens/offline-storage.md §5), behind the
 * thin `ContentSlice` (./content). Keeping it in one module keeps the module-level state (what is downloading, the
 * throttle) in one place; the slice binds `set` / `get` once.
 *
 * Nothing here runs, or touches the network, unless downloading is configured (`contentDownloadsEnabled()`: an
 * `apiBaseUrl` on iOS or Android). Without it the app is fully bundled and every entry point returns at once.
 */

type Api = {
  set(partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)): void;
  get(): AppState;
};
let api: Api | undefined;
const store = (): Api => {
  if (!api) throw new Error('the content slice is not bound to the store');
  return api;
};
export function bindContentSync(bound: Api): void {
  api = bound;
}

/** `kv` keys (device preferences, not part of the synced event log). */
export const DOWNLOAD_ON_CELLULAR_KEY = 'download_on_cellular';
export const REMOVED_UNITS_KEY = 'removed_units';

/** The automatic refresh after a session runs at most this often. */
export const AUTO_REFRESH_MIN_GAP_MS = 10 * 60 * 1000;

export type RefreshContentOptions = {
  /** Download even on mobile data (the learner confirmed "download now"). Never overrides being offline. */
  force?: boolean;
  /** The units to bring up to date and download. Default: the keep-local policy (`unitsToKeep`). Naming a unit clears its "removed by hand" mark. */
  unitIds?: string[];
};

// ---- device preferences -------------------------------------------------------------------------------------------

export async function loadContentPrefs(r: ProgressRepo): Promise<{ downloadOnCellular: boolean; removedUnits: string[] }> {
  const [cellular, removed] = await Promise.all([r.getKv(DOWNLOAD_ON_CELLULAR_KEY), r.getKv(REMOVED_UNITS_KEY)]);
  let removedUnits: string[] = [];
  try {
    const parsed: unknown = removed === null ? [] : JSON.parse(removed);
    if (Array.isArray(parsed)) removedUnits = [...new Set(parsed.filter((u): u is string => typeof u === 'string' && u !== ''))].sort();
  } catch {
    // a damaged value reads as "nothing removed"
  }
  return { downloadOnCellular: cellular === 'true', removedUnits };
}

// ---- module state -------------------------------------------------------------------------------------------------

type SyncState = {
  /** Bytes on disk of each downloaded unit. */
  inventory: Record<string, number>;
  /** Units the server has a pack for, once a refresh reached it. */
  serverUnits: Set<string> | undefined;
  downloading: Set<string>;
  queued: Map<string, string>;
  failed: Map<string, string>;
  /** Refreshes and removals run one after the other. */
  chain: Promise<unknown>;
  /** Tasks queued or running. */
  pending: number;
  timer: ReturnType<typeof setTimeout> | undefined;
  lastAutoAt: number | undefined;
  /** The unit list the last automatic refresh that reached the server asked for. */
  lastRequestedKey: string | undefined;
};

const sync: SyncState = {
  inventory: {},
  serverUnits: undefined,
  downloading: new Set(),
  queued: new Map(),
  failed: new Map(),
  chain: Promise.resolve(),
  pending: 0,
  timer: undefined,
  lastAutoAt: undefined,
  lastRequestedKey: undefined,
};

/** Forgets the throttle and what was waiting (the learner's progress was reset). What is on disk stays. */
export function resetContentSync(): void {
  if (sync.timer !== undefined) clearTimeout(sync.timer);
  sync.timer = undefined;
  sync.lastAutoAt = undefined;
  sync.lastRequestedKey = undefined;
  sync.serverUnits = undefined;
  sync.queued.clear();
  sync.failed.clear();
}

const logged = new Set<string>();
function warnOnce(key: string, message: string): void {
  if (logged.has(key)) return;
  logged.add(key);
  console.warn(`[content] ${message}`);
}
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// ---- status -------------------------------------------------------------------------------------------------------

function statusFor(removedUnits: readonly string[]): Record<string, UnitContentStatus> {
  return deriveContentStatus({
    unitIds: courseUnitIds(),
    bundled: new Set(bundledUnitIds),
    inventory: sync.inventory,
    downloading: sync.downloading,
    queued: sync.queued,
    failed: sync.failed,
    removed: new Set(removedUnits),
    ...(sync.serverUnits ? { serverUnits: sync.serverUnits } : {}),
  });
}

/** Recomputes `contentStatus` from what is known now. */
export function publishStatus(): void {
  const { set, get } = store();
  set({ contentStatus: statusFor(get().removedUnits) });
}

/** What `init()` puts in the store: the device preferences and the status of every unit (reads the disk inventory). */
export async function loadContentState(r: ProgressRepo): Promise<Pick<AppState, 'downloadOnCellular' | 'removedUnits' | 'contentStatus'>> {
  const [prefs, inventory] = await Promise.all([loadContentPrefs(r), contentInventory()]);
  sync.inventory = inventory;
  return { ...prefs, contentStatus: statusFor(prefs.removedUnits) };
}

// ---- keep-local policy on the live store --------------------------------------------------------------------------

async function currentPlan(): Promise<KeepEntry[]> {
  const { get } = store();
  const completed = new Set<StepId>((await getRepo().getCompletedSteps()).keys());
  // Units whose pack is not on the device have no steps in `steps`: stand-ins let the policy see the units ahead.
  const steps = pathWithAbsentUnits(get().steps, courseUnitIds());
  const { nextIndex } = derivePath(completed, steps);
  return keepPlan({ steps, completed, nextIndex, removedByUser: new Set(get().removedUnits) });
}

const keepMap = (plan: readonly KeepEntry[]): Record<string, KeepReason> => Object.fromEntries(plan.map((e) => [e.unitId, e.reason]));

async function saveRemovedUnits(removedUnits: string[]): Promise<void> {
  const { set } = store();
  const sorted = [...new Set(removedUnits)].sort();
  set({ removedUnits: sorted });
  await getRepo().setKv(REMOVED_UNITS_KEY, JSON.stringify(sorted));
}

// ---- refresh ------------------------------------------------------------------------------------------------------

/** Runs `task` after everything queued before it. Never rejects. */
function enqueue(task: () => Promise<void>): Promise<void> {
  sync.pending++;
  const run = sync.chain
    .then(task)
    .catch((e: unknown) => warnOnce('task', `content task failed: ${errorText(e)}`))
    .then(() => {
      sync.pending--;
    });
  sync.chain = run;
  return run;
}

const notOnDevice = (unitId: string): boolean => !bundledUnitIds.includes(unitId) && sync.inventory[unitId] === undefined;

async function doRefresh(opts: RefreshContentOptions & { auto?: { at: number } }): Promise<void> {
  const { set, get } = store();
  if (!contentDownloadsEnabled() || !get().ready) return;

  const plan = await currentPlan();
  set({ contentKeep: keepMap(plan) });

  let wanted: string[];
  if (opts.unitIds) {
    // The learner asked for these: a unit they deleted by hand is wanted again.
    wanted = [...new Set(opts.unitIds)];
    const removed = get().removedUnits.filter((u) => !wanted.includes(u));
    if (removed.length !== get().removedUnits.length) await saveRemovedUnits(removed);
  } else {
    wanted = plan.map((e) => e.unitId);
    // A unit the learner asked for that is still waiting for the network or for Wi-Fi is wanted too, so a later
    // refresh (the network coming back, the next lesson) fetches it even when the policy would not.
    for (const id of waitingForConnection()) if (!wanted.includes(id)) wanted.push(id);
    // Reaching a unit clears the mark; the policy already keeps the current unit whatever the learner removed.
    const current = plan.find((e) => e.reason === 'current')?.unitId;
    if (current !== undefined && get().removedUnits.includes(current)) await saveRemovedUnits(get().removedUnits.filter((u) => u !== current));
  }
  const key = wanted.join(',');
  if (opts.auto && key === sync.lastRequestedKey) return; // the frontier moved inside the units that are already kept

  for (const id of wanted) sync.queued.delete(id);
  const missing = wanted.filter(notOnDevice);

  const gate = downloadGate(await getConnection(), { allowCellular: get().downloadOnCellular, ...(opts.force !== undefined ? { force: opts.force } : {}) });
  // On mobile data the units the learner already played still download: the app no longer bundles them, and waiting
  // for Wi-Fi hid finished units and their reviews (Ben, 2026-11-04). The current and look-ahead units wait for Wi-Fi
  // as before (the Learn screen marks them "ממתינה להורדה").
  const essential =
    !gate.ok && gate.reason === 'wifi' && !opts.unitIds
      ? missing.filter((id) => !bundledUnitIds.includes(id) && plan.some((e) => e.unitId === id && e.reason === 'completed'))
      : [];
  if (!gate.ok) {
    for (const id of missing) {
      if (essential.includes(id)) continue;
      sync.failed.delete(id);
      sync.queued.set(id, gate.reason);
    }
    if (essential.length === 0) {
      publishStatus();
      return;
    }
    // Fetch the essential units now; the rest stays queued for Wi-Fi (`retryWaitingDownloads`).
    wanted = wanted.filter((id) => !missing.includes(id) || essential.includes(id));
    missing.splice(0, missing.length, ...essential);
  }

  if (opts.auto) sync.lastAutoAt = opts.auto.at; // only a refresh that reaches the server counts for the 10 minutes
  for (const id of missing) sync.failed.delete(id);
  sync.downloading = new Set(missing);
  set({ contentUpdating: true });
  publishStatus();
  try {
    const summary = await refreshContentInBackground({ unitIds: wanted });
    sync.inventory = await contentInventory();
    if (summary.serverUnits) sync.serverUnits = new Set(summary.serverUnits);
    if (summary.status === 'failed') {
      for (const id of missing) if (sync.inventory[id] === undefined) sync.failed.set(id, summary.error ?? 'storage');
      warnOnce(`refresh:${summary.error ?? 'storage'}`, `refresh failed (${summary.error ?? 'storage'}): ${summary.message ?? ''}`);
    } else if (summary.status !== 'skipped') {
      for (const id of wanted) sync.failed.delete(id);
      // A partial run (the look-ahead still waits for Wi-Fi) must not make the next automatic refresh a no-op.
      if (essential.length === 0) sync.lastRequestedKey = key;
    }
  } catch (e) {
    for (const id of missing) sync.failed.set(id, 'storage');
    warnOnce('refresh:throw', `refresh failed: ${errorText(e)}`);
  } finally {
    sync.downloading = new Set();
    set({ contentUpdating: false });
    publishStatus();
  }
}

/**
 * Brings the units in `opts.unitIds` (default: the policy's) up to date and downloads the ones that are missing, now,
 * under the network rule (Wi-Fi or ethernet, or mobile data when allowed or `force`d; offline never). Resolves when it
 * finished; never rejects. Runs after any refresh or removal already underway.
 */
export function refreshContent(opts: RefreshContentOptions = {}): Promise<void> {
  if (!contentDownloadsEnabled()) return Promise.resolve();
  if (sync.pending > 0 && opts.unitIds) {
    for (const id of opts.unitIds) if (notOnDevice(id) && !sync.downloading.has(id)) sync.queued.set(id, 'turn');
    publishStatus();
  }
  return enqueue(() => doRefresh(opts));
}

/**
 * The refresh the store starts by itself (after `init`, after each recorded lesson or checkpoint, since the frontier
 * moved): at most one per `AUTO_REFRESH_MIN_GAP_MS`; a request inside that window is not lost, it runs when the window
 * ends. A request whose unit list equals the last one that reached the server does nothing. Non-blocking, never rejects.
 */
export function scheduleContentRefresh(now: Date = new Date()): void {
  if (!contentDownloadsEnabled()) return;
  const wait = sync.lastAutoAt === undefined ? 0 : Math.min(AUTO_REFRESH_MIN_GAP_MS, sync.lastAutoAt + AUTO_REFRESH_MIN_GAP_MS - now.getTime());
  const start = (at: number) => {
    if (sync.timer !== undefined) clearTimeout(sync.timer);
    sync.timer = undefined;
    void enqueue(() => doRefresh({ auto: { at } }));
  };
  if (wait <= 0) start(now.getTime());
  else if (sync.timer === undefined) {
    sync.timer = setTimeout(() => {
      sync.timer = undefined;
      start(Date.now());
    }, wait);
  }
}

/** Resolves when every refresh and removal queued so far has finished (for tests, and callers that must not race one). */
export async function whenContentIdle(): Promise<void> {
  while (sync.pending > 0) await sync.chain;
}

// ---- actions ------------------------------------------------------------------------------------------------------

/**
 * Deletes a downloaded unit and marks it removed by hand, so the automatic refresh does not fetch it again (until the
 * learner downloads it or reaches it). A unit that is only bundled has nothing to remove and is left alone; a bundled
 * unit with a newer download goes back to its bundled copy. The current unit is deleted too, and comes back with the
 * next refresh (the policy always keeps it).
 */
export function removeDownloadedUnit(unitId: string): Promise<void> {
  if (!contentDownloadsEnabled()) return Promise.resolve();
  return enqueue(async () => {
    if (!courseUnitIds().includes(unitId)) return;
    sync.inventory = await contentInventory();
    const downloaded = sync.inventory[unitId] !== undefined;
    if (bundledUnitIds.includes(unitId) && !downloaded) return;
    await saveRemovedUnits([...store().get().removedUnits, unitId]);
    if (downloaded) {
      await removeContentUnit(unitId);
      sync.inventory = await contentInventory();
    }
    sync.queued.delete(unitId);
    sync.failed.delete(unitId);
    publishStatus();
  });
}

/** Units queued because there was no network, or because they wait for Wi-Fi. */
function waitingForConnection(): string[] {
  return [...sync.queued].filter(([, reason]) => reason === 'network' || reason === 'wifi').map(([id]) => id);
}

/**
 * The device's connection changed (`onConnectionChange`): the downloads that waited for it start now, when this
 * connection lets them (online for the ones without a network; Wi-Fi, or mobile data the learner allowed, for the
 * ones waiting for Wi-Fi). Does nothing when nothing waits or the connection still does not allow it. Never rejects.
 */
export function retryWaitingDownloads(connection: Connection): void {
  if (!contentDownloadsEnabled() || !store().get().ready) return;
  const allowCellular = store().get().downloadOnCellular;
  const unblocked = [...sync.queued.values()].some(
    (reason) => (reason === 'network' || reason === 'wifi') && downloadGate(connection, { allowCellular }).ok,
  );
  if (unblocked) void refreshContent();
}

/** Saves the "download on mobile data" device preference; turning it on starts the downloads that wait for Wi-Fi. */
export async function setDownloadOnCellular(on: boolean): Promise<void> {
  const { set } = store();
  await getRepo().setKv(DOWNLOAD_ON_CELLULAR_KEY, String(on));
  set({ downloadOnCellular: on });
  if (on && [...sync.queued.values()].includes('wifi')) void refreshContent();
}

// ---- following content changes ------------------------------------------------------------------------------------

const sameIndices = (a: readonly number[] = [], b: readonly number[] = []) => a.length === b.length && a.every((v, i) => v === b[i]);

/**
 * Makes `path` (`nextIndex` and the catch-up lessons `newBefore`) agree with the current `steps` (derived from the completed step ids, never from an index
 * that was computed against another list). A session being written while the steps are swapped can leave the index
 * of the old list in the store; reading after the swap and re-checking converges on the right value.
 */
export async function settlePath(): Promise<void> {
  const { set, get } = store();
  for (let attempt = 0; attempt < 3; attempt++) {
    const steps = get().steps;
    const path = await loadPathState(getRepo(), steps);
    if (get().steps !== steps) continue;
    const cur = get().path;
    if (cur.nextIndex === path.nextIndex && sameIndices(cur.newBefore, path.newBefore)) return;
    set({ path });
  }
}

/**
 * After `applyPacks` replaced the course: rebuild the steps, keep the learner at the same step (by step id: units that
 * came or went do not move them), refresh the numbers that depend on the lexicon, and the unit status. Never rejects.
 */
export async function handleContentChanged(): Promise<void> {
  const { set, get } = store();
  try {
    if (!get().ready) return;
    set({ steps: buildPath(get().prefs.includeSection0) });
    await settlePath();
    await get().refreshDue();
    sync.inventory = await contentInventory();
    publishStatus();
  } catch (e) {
    warnOnce('changed', `could not follow the content change: ${errorText(e)}`);
  }
}
