import type { KeepReason } from '@app/core';
import type { StateCreator } from 'zustand';

import { onContentChanged } from '../content';
import type { Connection } from '../packs/connection';
import {
  bindContentSync,
  handleContentChanged,
  refreshContent,
  removeDownloadedUnit,
  retryWaitingDownloads,
  scheduleContentRefresh,
  setDownloadOnCellular,
  type RefreshContentOptions,
} from './contentSync';
import type { UnitContentStatus } from './contentStatus';
import type { AppState } from './types';

export type { RefreshContentOptions } from './contentSync';

/**
 * Downloaded content (ADR 0007 §4, docs/screens/offline-storage.md): which units are on the device, what is being
 * fetched, and the learner's controls. Everything is inert without an `apiBaseUrl` (and on web): `contentStatus` then
 * reports every unit of the bundle as `bundled`, nothing is ever downloaded or queued.
 */
export type ContentSlice = {
  /**
   * The state of every unit of the course (`courseUnitIds()`, including units whose pack is not published yet, which are
   * `missing` with reason `unpublished` once a refresh learned that). Filled by `init()` and kept current. See `ContentUnitState`.
   */
  contentStatus: Record<string, UnitContentStatus>;
  /** A refresh is downloading or checking for content right now. */
  contentUpdating: boolean;
  /**
   * Why each unit the keep-local policy holds is held (`current`, `completed`, `next`): the reason chips of the storage
   * screen. Set by the refresh, so it is empty until the first one has run (never, when downloading is not configured).
   */
  contentKeep: Record<string, KeepReason>;
  /** Device preference (kv `download_on_cellular`, default false): download on mobile data too. */
  downloadOnCellular: boolean;
  /** Units the learner deleted by hand (kv `removed_units`): the automatic refresh does not download them again. Mostly internal; `contentStatus` carries it as reason `removed`. */
  removedUnits: string[];

  /**
   * Brings units up to date and downloads the missing ones: `opts.unitIds` (a manual download; clears their "removed"
   * mark) or, by default, the units the policy keeps (`unitsToKeep`: units with a completed step, the current unit and
   * the next two). Runs now, after any refresh already underway. `opts.force` downloads on mobile data although
   * `downloadOnCellular` is off (the learner confirmed). Offline, or on mobile data without permission, the units
   * become `queued` instead. Resolves when done; never rejects; does nothing when downloading is not configured.
   */
  refreshContent(opts?: RefreshContentOptions): Promise<void>;
  /**
   * Deletes a downloaded unit's files (pack, audio, clips nothing else needs) and marks it removed by hand. Bundled units
   * cannot be removed (no-op); a bundled unit that has a newer download goes back to the bundled copy. Not-downloaded
   * units are just marked (this is how a queued unit is cancelled). The current unit comes back with the next refresh.
   */
  removeDownloadedUnit(unitId: string): Promise<void>;
  /** Saves `downloadOnCellular`; turning it on starts the downloads that were waiting for Wi-Fi. */
  setDownloadOnCellular(on: boolean): Promise<void>;
  /**
   * Starts the automatic refresh: at most once per 10 minutes (a request inside the window runs at its end), and not
   * at all when the policy's unit list has not changed since the last refresh that reached the server. `init()` and
   * the `record*Result` actions call it; screens do not need to.
   */
  scheduleContentRefresh(now?: Date): void;
  /** The connection changed (the root layout listens): starts the downloads that waited for the network or for Wi-Fi, if it lets them. */
  retryWaitingDownloads(connection: Connection): void;
};

let subscribed = false;

export const createContentSlice: StateCreator<AppState, [], [], ContentSlice> = (set, get) => {
  bindContentSync({ set, get });
  if (!subscribed) {
    subscribed = true;
    // Once for the app's lifetime: the course is replaced by `applyPacks` (after a download or a removal).
    onContentChanged(() => {
      void handleContentChanged();
    });
  }
  return {
    contentStatus: {},
    contentUpdating: false,
    contentKeep: {},
    downloadOnCellular: false,
    removedUnits: [],

    refreshContent: (opts) => refreshContent(opts),
    removeDownloadedUnit: (unitId) => removeDownloadedUnit(unitId),
    setDownloadOnCellular: (on) => setDownloadOnCellular(on),
    scheduleContentRefresh: (now) => scheduleContentRefresh(now),
    retryWaitingDownloads: (connection) => retryWaitingDownloads(connection),
  };
};
