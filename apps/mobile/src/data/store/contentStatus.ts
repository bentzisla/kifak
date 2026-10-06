/** What the storage screen and the unit cards need to know about each unit's content on this device. */
export type ContentUnitState =
  /** In the app. `bytes` (when set) is a newer downloaded version of it that is in use. */
  | 'bundled'
  /** A downloaded pack is in use. */
  | 'downloaded'
  /** A refresh that fetches it is running. */
  | 'downloading'
  /** It should be downloaded but is waiting. `reason`: `wifi` (mobile data not allowed), `network` (offline), `turn` (another refresh is running). */
  | 'queued'
  /** Not on the device and not being fetched. `reason`: `unpublished` (the server has no pack for it), `removed` (the learner deleted it). */
  | 'missing'
  /** The last attempt failed. `reason`: the update error (`network`, `server`, `verify`, `unsupported`, `storage`). */
  | 'failed';

export type UnitContentStatus = { state: ContentUnitState; bytes?: number; reason?: string };

export type ContentStatusInput = {
  /** Every unit of the course, in course order. */
  unitIds: readonly string[];
  /** Units whose content is part of the app. */
  bundled: ReadonlySet<string>;
  /** Bytes on disk of each downloaded unit. */
  inventory: Readonly<Record<string, number>>;
  downloading: ReadonlySet<string>;
  /** unit id -> why it waits. */
  queued: ReadonlyMap<string, string>;
  /** unit id -> why the last attempt failed. */
  failed: ReadonlyMap<string, string>;
  /** Units the learner deleted by hand. */
  removed: ReadonlySet<string>;
  /** Units the server has a pack for, once a refresh has reached the server in this session. */
  serverUnits?: ReadonlySet<string>;
};

/**
 * The state of every unit. A unit that works offline is `bundled` or `downloaded` whatever else is going on (an update
 * of it in the background changes nothing the learner sees); only a unit that is not on the device can be
 * `downloading`, `queued`, `failed` or `missing`.
 */
export function deriveContentStatus(input: ContentStatusInput): Record<string, UnitContentStatus> {
  const out: Record<string, UnitContentStatus> = {};
  for (const id of input.unitIds) {
    const bytes = input.inventory[id];
    if (input.bundled.has(id)) out[id] = bytes === undefined ? { state: 'bundled' } : { state: 'bundled', bytes };
    else if (bytes !== undefined) out[id] = { state: 'downloaded', bytes };
    else if (input.downloading.has(id)) out[id] = { state: 'downloading' };
    else if (input.failed.has(id)) out[id] = { state: 'failed', reason: input.failed.get(id)! };
    else if (input.queued.has(id)) out[id] = { state: 'queued', reason: input.queued.get(id)! };
    else if (input.serverUnits && !input.serverUnits.has(id)) out[id] = { state: 'missing', reason: 'unpublished' };
    else out[id] = input.removed.has(id) ? { state: 'missing', reason: 'removed' } : { state: 'missing' };
  }
  return out;
}
