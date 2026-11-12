import { decodeAudioBundle } from './audioBundle';
import {
  indexedKeys,
  indexedUnits,
  keepUnitsOnly,
  parseClipIndex,
  selectGarbage,
  serializeClipIndex,
  withUnitClips,
  type ClipIndex,
} from './audioIndex';
import { CLIP_KEY, diffSlots, emptySlots, parseAppliedManifest, parseRemoteManifest, planUpdate } from './manifest';
import { packsOlderThanApp } from './version';
import type {
  AppliedManifest,
  AudioEntry,
  LoadedPacks,
  LocalContent,
  PackFileEntry,
  RemoteManifest,
  SlotState,
  UpdateError,
  UpdateOptions,
  UpdateSummary,
} from './types';

/*
 * The content store's logic on top of a tiny file/network interface (`PackIO`), so the whole flow (fetch the
 * manifest, diff, download, verify, swap, garbage-collect, load) is tested in vitest against an in-memory fake
 * and only the thin adapter in store.native.ts touches expo-file-system.
 *
 * Layout under `documentDirectory/content/` (paths below are relative to it):
 *
 *   manifest.json                 the last fully applied state (AppliedManifest); manifest.json.tmp while it is replaced
 *   audio-index.json              ttsKey -> unit ids (see audioIndex.ts); audio-index.json.tmp likewise
 *   core.<hash>.json              downloaded packs, under the same names the server uses
 *   lexicon.<hash>.json
 *   units/<unitId>.<hash>.json
 *   audio/<ttsKey>.mp3            clips extracted from the audio bundles (the .bin itself is not kept)
 *   tmp/*.part                    downloads in flight, cleared at the start of every update
 */

export const MANIFEST_FILE = 'manifest.json';
export const AUDIO_INDEX_FILE = 'audio-index.json';
export const TMP_DIR = 'tmp';
export const clipPath = (key: string) => `audio/${key}.mp3`;

/** An update failure with the reason the UI can show (docs/screens/offline-storage.md `lastError`). */
export class PackError extends Error {
  constructor(
    readonly kind: Exclude<UpdateError, 'disabled'>,
    message: string,
  ) {
    super(message);
    this.name = 'PackError';
  }
}

/**
 * Everything the content store needs from the platform. Paths are posix and relative to `content/`; the parent
 * directories of a file that is written or moved to are created as needed.
 */
export interface PackIO {
  /** GET as text. Throws `PackError('network')` (no connection, timeout) or `PackError('server')` (non-2xx). */
  fetchText(url: string): Promise<string>;
  /** GET as bytes; `expectedSize` (when known) scales the timeout. Throws like `fetchText`. */
  fetchBytes(url: string, expectedSize?: number): Promise<Uint8Array>;
  /** SHA-256 as 64 lowercase hex characters. */
  sha256Hex(bytes: Uint8Array): Promise<string>;
  readText(path: string): Promise<string | undefined>;
  readBytes(path: string): Promise<Uint8Array | undefined>;
  /** Size in bytes, undefined when the file does not exist. */
  size(path: string): Promise<number | undefined>;
  writeText(path: string, text: string): Promise<void>;
  writeBytes(path: string, bytes: Uint8Array): Promise<void>;
  /** Moves a file; an existing destination is replaced. */
  move(from: string, to: string): Promise<void>;
  /** Deletes a file; no error when it does not exist. */
  remove(path: string): Promise<void>;
  /** The names of the files in a directory ('' is the content root), [] when it does not exist. */
  list(dir: string): Promise<string[]>;
}

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function bytesEqual(a: Uint8Array | undefined, b: Uint8Array): boolean {
  if (a === undefined || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Lowercase hex of a digest (what `PackIO.sha256Hex` returns). */
export function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += (b < 16 ? '0' : '') + b.toString(16);
  return out;
}

/** Writes `path` so that a crash leaves either the old or the new content readable (see `readJson`). */
async function writeAtomic(io: PackIO, path: string, text: string): Promise<void> {
  const tmp = `${path}.tmp`;
  await io.writeText(tmp, text);
  await io.move(tmp, path);
}

/**
 * Reads a JSON file written by `writeAtomic`. If `path` is missing or unreadable, the completed `path.tmp` of an
 * interrupted replace is used (the old file is only removed after the new one was written in full).
 * `unreadable` tells a file that is there but broken from one that is not there at all.
 */
async function readJson(io: PackIO, path: string): Promise<{ value: unknown; unreadable: boolean }> {
  let unreadable = false;
  for (const candidate of [path, `${path}.tmp`]) {
    try {
      const text = await io.readText(candidate);
      if (text !== undefined) return { value: JSON.parse(text) as unknown, unreadable: false };
    } catch {
      unreadable = true;
    }
  }
  return { value: undefined, unreadable };
}

async function readClipIndex(io: PackIO): Promise<ClipIndex> {
  return parseClipIndex((await readJson(io, AUDIO_INDEX_FILE)).value);
}

/** The applied manifest, or why there is none usable. A missing file is not a problem (first run). */
async function readApplied(io: PackIO): Promise<{ applied: AppliedManifest | null; problem?: string }> {
  const { value, unreadable } = await readJson(io, MANIFEST_FILE);
  if (value === undefined) return unreadable ? { applied: null, problem: `${MANIFEST_FILE} is not readable` } : { applied: null };
  const parsed = parseAppliedManifest(value);
  return parsed.ok ? { applied: parsed.value } : { applied: null, problem: parsed.reason };
}

/** Is the file there with the size the manifest says? */
async function hasFile(io: PackIO, entry: PackFileEntry): Promise<boolean> {
  return (await io.size(entry.file)) === entry.size;
}

/** Keeps the slots whose files are on disk and, for audio, whose clips the index knows. */
async function usableSlots(io: PackIO, applied: SlotState, index: ClipIndex): Promise<SlotState> {
  const out = emptySlots();
  if (applied.core && (await hasFile(io, applied.core))) out.core = applied.core;
  if (applied.lexicon && (await hasFile(io, applied.lexicon))) out.lexicon = applied.lexicon;
  for (const [id, e] of Object.entries(applied.units)) if (await hasFile(io, e)) out.units[id] = e;
  const withClips = indexedUnits(index);
  for (const [id, e] of Object.entries(applied.audio)) if (withClips.has(id)) out.audio[id] = e;
  return out;
}

async function clearTmp(io: PackIO): Promise<void> {
  for (const name of await io.list(TMP_DIR)) {
    try {
      await io.remove(`${TMP_DIR}/${name}`);
    } catch {
      // a leftover temp file is harmless
    }
  }
}

/** Downloads one entry and checks its size and SHA-256. A missing pack is the server's SPA fallback page: the hash catches it. */
async function downloadVerified(io: PackIO, baseUrl: string, entry: PackFileEntry): Promise<Uint8Array> {
  const bytes = await io.fetchBytes(`${baseUrl}/content/${entry.file}`, entry.size);
  if (bytes.length !== entry.size) throw new PackError('verify', `${entry.file}: expected ${entry.size} bytes, got ${bytes.length}`);
  if ((await io.sha256Hex(bytes)) !== entry.sha256) throw new PackError('verify', `${entry.file}: SHA-256 does not match the manifest`);
  return bytes;
}

/** Is a pack file from an earlier, interrupted run already on disk, complete and correct? */
async function isVerifiedOnDisk(io: PackIO, entry: PackFileEntry): Promise<boolean> {
  if (!(await hasFile(io, entry))) return false;
  const bytes = await io.readBytes(entry.file);
  return bytes !== undefined && bytes.length === entry.size && (await io.sha256Hex(bytes)) === entry.sha256;
}

/** Writes the clips of a verified audio bundle to `audio/`; returns their keys. Clips that are already there and identical are kept. */
async function extractClips(io: PackIO, entry: AudioEntry, bytes: Uint8Array): Promise<string[]> {
  let clips: Map<string, Uint8Array>;
  try {
    clips = decodeAudioBundle(bytes);
  } catch (e) {
    throw new PackError('verify', `${entry.file}: ${errorMessage(e)}`);
  }
  if (clips.size !== entry.clips) throw new PackError('verify', `${entry.file}: ${clips.size} clips, the manifest says ${entry.clips}`);
  for (const key of clips.keys()) if (!CLIP_KEY.test(key)) throw new PackError('verify', `${entry.file}: bad clip key ${key}`);
  for (const [key, clip] of clips) {
    const path = clipPath(key);
    // A clip that is already there and identical is kept (units share clips). One cut short by a crash has the wrong
    // size and is written again; it is not in the index yet either (the index is written after all clips), so nothing
    // plays it in the meantime. The same key with other bytes (a re-voiced clip) is replaced.
    if ((await io.size(path)) === clip.length && bytesEqual(await io.readBytes(path), clip)) continue;
    await io.writeBytes(path, clip);
  }
  return [...clips.keys()];
}

async function fetchRemoteManifest(io: PackIO, baseUrl: string): Promise<RemoteManifest> {
  const text = await io.fetchText(`${baseUrl}/content/manifest.json`);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    // The Worker answers an unknown path with the web app's index.html (SPA fallback), status 200.
    throw new PackError('server', 'the manifest is not JSON');
  }
  const parsed = parseRemoteManifest(raw);
  if (!parsed.ok) throw new PackError(parsed.code === 'unsupported' ? 'unsupported' : 'server', parsed.reason);
  return parsed.value;
}

/** The bundled unit ids of a baseline: the units whose pack or audio the app itself carries. */
export const bundledIdsOf = (baseline: SlotState): Set<string> => new Set([...Object.keys(baseline.units), ...Object.keys(baseline.audio)]);

/**
 * A baseline under which `planUpdate` treats the server's core, lexicon and bundled units as already bundled: nothing of
 * them is fetched and a downloaded copy of them is dropped. Only the units the app does not bundle are planned.
 */
function bundleWins(remote: RemoteManifest, baseline: SlotState): SlotState {
  const out: SlotState = { core: remote.core, lexicon: remote.lexicon, units: {}, audio: {} };
  for (const id of bundledIdsOf(baseline)) {
    const r = remote.units[id];
    if (!r) continue;
    out.units[id] = { file: r.file, size: r.size, sha256: r.sha256 };
    if (r.audio) out.audio[id] = r.audio;
  }
  return out;
}

export interface UpdateContext {
  io: PackIO;
  /** `apiBaseUrl` without a trailing slash; '' disables downloading. */
  baseUrl: string;
  /** The bundled content as slots (`baselineFromManifest`). */
  baseline: SlotState;
  /** The running app's version. A manifest built for an older app is not downloaded from. Unknown: no such check. */
  appVersion?: string;
}

const summary = (over: Partial<UpdateSummary> & Pick<UpdateSummary, 'status'>): UpdateSummary => ({
  downloaded: [],
  downloadedBytes: 0,
  units: [],
  removed: 0,
  ...over,
});

/**
 * Brings the downloaded content up to date with the server. Never throws.
 *
 *  1. fetch `manifest.json` and validate it (versions, file names); a manifest whose `minAppVersion` (the app version
 *     the packs were built with) is older than `ctx.appVersion` is not downloaded from: the bundle is newer;
 *  2. diff against what is applied and what is bundled (`planUpdate`): only files whose hash differs are fetched;
 *  3. download each file, check its size and SHA-256, move it into place under its hashed name (an interrupted
 *     earlier run's complete files are reused); audio bundles are decoded and their clips written to `audio/`;
 *  4. only when every file verified: write `audio-index.json`, then `manifest.json` (both atomically: the commit);
 *  5. delete what the new manifest no longer references.
 * Any failure before step 4 leaves the applied state, and so the app's content, exactly as it was.
 */
export async function runUpdate(ctx: UpdateContext, options: UpdateOptions = {}): Promise<UpdateSummary> {
  const { io, baseUrl } = ctx;
  if (baseUrl === '') return summary({ status: 'skipped', error: 'disabled', message: 'no apiBaseUrl is configured' });

  let contentVersion: string | undefined;
  try {
    await clearTmp(io);
    const remote = await fetchRemoteManifest(io, baseUrl);
    contentVersion = remote.contentVersion;
    // Packs built with an older app than this one are older than the bundle: they never replace what the app bundles
    // (core, lexicon, the bundled units; rule A, ADR 0007 §4). Units the app does not bundle still come from them: an
    // older copy beats none (2026-11-12: the Worker stayed at 1.10.29 while the phone ran 1.10.38, and every unit after
    // U08 vanished, "back to my place" pointed at U08 and every download said it did not start).
    const older = packsOlderThanApp(remote.minAppVersion, ctx.appVersion);
    const baseline = older ? bundleWins(remote, ctx.baseline) : ctx.baseline;
    const serverUnits = [...new Set([...remote.order, ...Object.keys(remote.units)])].filter((id) => remote.units[id]);

    const index = await readClipIndex(io);
    const stored = (await readApplied(io)).applied;
    const storedSlots = stored ?? emptySlots();
    const applied = await usableSlots(io, storedSlots, index);
    const plan = planUpdate({ remote, applied, baseline, unitIds: options.unitIds });
    const ignoredOlder = older || undefined;

    // Compared with what the manifest file says, not with the usable part of it: dangling entries get rewritten.
    const diff = diffSlots(plan.next, storedSlots);
    const missingUnits = plan.missingUnits.length > 0 ? plan.missingUnits : undefined;
    // The manifest on disk also says which app its packs were built for (`loadLocal` ignores them when that is older than
    // the app). An app update that changed no pack fetches nothing, so without this the old stamp stayed and every
    // downloaded unit stayed hidden (Ben, 2026-11-07: U09 on read "בקרוב" after 1.10.21): rewrite it whenever it differs.
    const restamp =
      stored !== null &&
      (stored.minAppVersion !== remote.minAppVersion ||
        stored.schemaVersion !== remote.schemaVersion ||
        stored.packVersion !== remote.packVersion ||
        stored.contentVersion !== remote.contentVersion);
    if (plan.fetch.length === 0 && !diff.changed && !restamp) return summary({ status: 'up-to-date', contentVersion, missingUnits, serverUnits, ignoredOlder });

    const downloaded: string[] = [];
    let downloadedBytes = 0;
    const clipsByUnit = new Map<string, string[]>();
    for (const item of plan.fetch) {
      if (item.kind === 'audio') {
        const bytes = await downloadVerified(io, baseUrl, item.entry);
        downloaded.push(item.entry.file);
        downloadedBytes += bytes.length;
        clipsByUnit.set(item.unitId!, await extractClips(io, item.entry as AudioEntry, bytes));
      } else if (!(await isVerifiedOnDisk(io, item.entry))) {
        const bytes = await downloadVerified(io, baseUrl, item.entry);
        const part = `${TMP_DIR}/${item.entry.file.replace(/\//g, '_')}.part`;
        await io.writeBytes(part, bytes);
        await io.move(part, item.entry.file);
        downloaded.push(item.entry.file);
        downloadedBytes += bytes.length;
      }
    }

    // Commit. The index first (adding clips for a state that is not committed yet is harmless), then the manifest.
    let nextIndex = index;
    for (const [unitId, keys] of clipsByUnit) nextIndex = withUnitClips(nextIndex, unitId, keys);
    nextIndex = keepUnitsOnly(nextIndex, new Set(Object.keys(plan.next.audio)));
    await writeAtomic(io, AUDIO_INDEX_FILE, serializeClipIndex(nextIndex));
    const manifest: AppliedManifest = {
      format: 1,
      packVersion: remote.packVersion,
      schemaVersion: remote.schemaVersion,
      contentVersion: remote.contentVersion,
      minAppVersion: remote.minAppVersion,
      ...plan.next,
    };
    await writeAtomic(io, MANIFEST_FILE, JSON.stringify(manifest));

    const removed = await collectGarbage(io, manifest, nextIndex);
    return summary({ status: 'updated', contentVersion, downloaded, downloadedBytes, units: diff.units, removed, missingUnits, serverUnits, ignoredOlder });
  } catch (e) {
    return summary({
      status: 'failed',
      error: e instanceof PackError ? e.kind : 'storage',
      message: errorMessage(e),
      contentVersion,
    });
  }
}

/** Deletes pack files and clips the applied state does not reference; returns how many were deleted. Never throws. */
export async function collectGarbage(io: PackIO, applied: SlotState, index: ClipIndex): Promise<number> {
  let removed = 0;
  try {
    const present = { root: await io.list(''), units: await io.list('units'), audio: await io.list('audio') };
    for (const path of selectGarbage(applied, index, present)) {
      try {
        await io.remove(path);
        removed++;
      } catch {
        // retried by the next update's garbage collection
      }
    }
  } catch {
    // listing failed: nothing is deleted, nothing breaks
  }
  return removed;
}

/**
 * Deletes a unit's downloaded pack and audio bundle and the clips no other unit needs. The unit goes back to the
 * bundled content, or (not bundled) is gone until it is downloaded again. Never throws.
 *
 * Commit order: the manifest first (the unit is no longer applied), then the clip index, then the garbage collection
 * of the files. A crash after the manifest leaves the unit removed, plus index keys and clips nothing applied needs;
 * the next garbage collection (the next removal, or an update that changes the downloaded state) deletes them, and
 * until then they are harmless: nothing that is applied points at a missing file. A clip that another applied unit's bundle also
 * contains stays (`keepUnitsOnly` drops only this unit from the index). Returns false when nothing of the unit was
 * downloaded, or when the applied state could not be read or written (the downloaded content is then left as it is).
 */
export async function runRemoveUnit(io: PackIO, unitId: string): Promise<boolean> {
  try {
    const { applied } = await readApplied(io);
    if (!applied || (!applied.units[unitId] && !applied.audio[unitId])) return false;
    const { [unitId]: _unit, ...units } = applied.units;
    const { [unitId]: _audio, ...audio } = applied.audio;
    const manifest: AppliedManifest = { ...applied, units, audio };
    await writeAtomic(io, MANIFEST_FILE, JSON.stringify(manifest));
    const index = keepUnitsOnly(await readClipIndex(io), new Set(Object.keys(audio)));
    await writeAtomic(io, AUDIO_INDEX_FILE, serializeClipIndex(index));
    await collectGarbage(io, manifest, index);
    return true;
  } catch {
    return false;
  }
}

/**
 * Bytes on disk per downloaded unit (its pack plus its audio bundle), for the units whose files are all there.
 * Reads only the applied manifest, the clip index and file sizes (not the packs), so it is cheap. Never throws.
 */
export async function loadInventory(io: PackIO): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  try {
    const { applied } = await readApplied(io);
    if (!applied) return out;
    const usable = await usableSlots(io, applied, await readClipIndex(io));
    for (const [id, entry] of Object.entries(usable.units)) out[id] = entry.size;
    for (const [id, entry] of Object.entries(usable.audio)) out[id] = (out[id] ?? 0) + entry.size;
  } catch {
    // an unreadable store reads as empty
  }
  return out;
}

async function loadPackFile(io: PackIO, entry: PackFileEntry): Promise<unknown> {
  if ((await io.size(entry.file)) !== entry.size) throw new Error(`${entry.file} is missing or has the wrong size`);
  const text = await io.readText(entry.file);
  if (text === undefined) throw new Error(`${entry.file} is missing`);
  return JSON.parse(text) as unknown;
}

/**
 * Reads the downloaded content: the applied manifest, its pack files, and which clips exist. Never throws.
 * If anything the manifest references is missing, the wrong size or not JSON, ALL downloaded packs are ignored
 * (`problems` says why) and the app runs on the bundled content: a half-applied mix is worse than none. The clips
 * are independent files and stay usable.
 *
 * Packs applied from a manifest built for an OLDER app than `appVersion` (a missing `minAppVersion` counts as oldest)
 * never replace what the app bundles: the bundle came with the newer app and is newer than they are (rule A, ADR 0007
 * §4). Given `bundledUnitIds`, their units the app does not bundle are still loaded (an older unit beats no unit) and
 * their core and lexicon are not; without it all of them are ignored. A later update from a manifest that is not older
 * replaces them.
 */
export async function loadLocal(io: PackIO, appVersion?: string, bundledUnitIds?: ReadonlySet<string>): Promise<LocalContent> {
  const problems: string[] = [];
  let clipKeys = new Set<string>();
  try {
    clipKeys = indexedKeys(await readClipIndex(io));
  } catch (e) {
    problems.push(`audio index: ${errorMessage(e)}`);
  }
  const none = (): LocalContent => ({ units: [], applied: null, clipKeys, problems });

  try {
    const { applied, problem } = await readApplied(io);
    if (problem) problems.push(problem);
    if (!applied) return none();
    if (packsOlderThanApp(applied.minAppVersion, appVersion)) {
      // Without the list of bundled units nothing older is used. With it, only the units the app does not bundle are.
      if (!bundledUnitIds) {
        problems.push(`the downloaded packs were built for app ${applied.minAppVersion || '(unknown version)'}, older than ${appVersion}: the bundled content is newer`);
        return { units: [], applied: null, clipKeys: new Set<string>(), problems };
      }
      const units: PackFileEntry[] = Object.entries(applied.units).filter(([id]) => !bundledUnitIds.has(id)).map(([, e]) => e);
      const packs: LoadedPacks = { units: [], schemaVersion: applied.schemaVersion };
      for (const entry of units) packs.units.push((await loadPackFile(io, entry)) as LoadedPacks['units'][number]);
      return { ...packs, applied, clipKeys, problems };
    }

    const load = (entry: PackFileEntry) => loadPackFile(io, entry);
    const packs: LoadedPacks = { units: [], schemaVersion: applied.schemaVersion };
    if (applied.core) packs.core = (await load(applied.core)) as LoadedPacks['core'];
    if (applied.lexicon) packs.lexicon = (await load(applied.lexicon)) as LoadedPacks['lexicon'];
    for (const entry of Object.values(applied.units)) packs.units.push((await load(entry)) as LoadedPacks['units'][number]);
    return { ...packs, applied, clipKeys, problems };
  } catch (e) {
    problems.push(errorMessage(e));
    return none();
  }
}

/** The ttsKeys that have a downloaded clip (after an update). Never throws. */
export async function loadClipKeys(io: PackIO): Promise<Set<string>> {
  try {
    return indexedKeys(await readClipIndex(io));
  } catch {
    return new Set();
  }
}
