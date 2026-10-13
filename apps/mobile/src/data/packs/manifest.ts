import {
  SUPPORTED_PACK_VERSION,
  SUPPORTED_SCHEMA_VERSION,
  type AppliedManifest,
  type AudioEntry,
  type PackFileEntry,
  type RemoteManifest,
  type SlotState,
} from './types';

/*
 * Pure logic around the manifest: validating the remote and the applied manifest, and deciding which files an
 * update has to fetch ("the diff"). No I/O, so it is unit-tested with vitest.
 */

export type Parsed<T> = { ok: true; value: T } | { ok: false; code: 'invalid' | 'unsupported'; reason: string };
const ok = <T>(value: T): Parsed<T> => ({ ok: true, value });
const invalid = (reason: string): Parsed<never> => ({ ok: false, code: 'invalid', reason });
const unsupported = (reason: string): Parsed<never> => ({ ok: false, code: 'unsupported', reason });

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

const SHA256 = /^[0-9a-f]{64}$/;
const UNIT_ID = /^[A-Za-z0-9_-]{1,32}$/;
/** A `ttsKey` is the file name of a clip, so it must not be able to name another path. */
export const CLIP_KEY = /^[A-Za-z0-9_-]{1,64}$/;
/** No pack is anywhere near this; a bigger declared size means a broken or hostile manifest. */
export const MAX_PACK_BYTES = 64 * 1024 * 1024;

/**
 * File names are determined by the content hash (tools/build-packs: `<name>.<first 16 hex of sha256>.<ext>`).
 * Checking the manifest's `file` against them also keeps a hostile manifest from naming `../anything`.
 */
export const packFileName = {
  core: (sha256: string) => `core.${sha256.slice(0, 16)}.json`,
  lexicon: (sha256: string) => `lexicon.${sha256.slice(0, 16)}.json`,
  unit: (unitId: string) => (sha256: string) => `units/${unitId}.${sha256.slice(0, 16)}.json`,
  audio: (unitId: string) => (sha256: string) => `audio/${unitId}.${sha256.slice(0, 16)}.bin`,
};

function entry(raw: unknown, label: string, expectedFile: (sha256: string) => string): Parsed<PackFileEntry> {
  if (!isRecord(raw)) return invalid(`${label}: not an object`);
  const { file, size, sha256 } = raw;
  if (typeof sha256 !== 'string' || !SHA256.test(sha256)) return invalid(`${label}: bad sha256`);
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 0 || size > MAX_PACK_BYTES) return invalid(`${label}: bad size`);
  if (file !== expectedFile(sha256)) return invalid(`${label}: unexpected file name ${String(file)}`);
  return ok({ file, size, sha256 });
}

function audioEntry(raw: unknown, label: string, unitId: string): Parsed<AudioEntry> {
  const e = entry(raw, label, packFileName.audio(unitId));
  if (!e.ok) return e;
  const clips = (raw as Record<string, unknown>).clips;
  if (typeof clips !== 'number' || !Number.isInteger(clips) || clips < 0) return invalid(`${label}: bad clips count`);
  return ok({ ...e.value, clips });
}

/** The two version numbers of a manifest, or why this app cannot use it. */
function versions(raw: Record<string, unknown>, what: string): Parsed<{ packVersion: number; schemaVersion: number }> {
  const { packVersion, schemaVersion } = raw;
  if (typeof packVersion !== 'number' || !Number.isInteger(packVersion) || packVersion < 1) return invalid(`${what}: no valid packVersion`);
  if (typeof schemaVersion !== 'number' || !Number.isInteger(schemaVersion) || schemaVersion < 1) return invalid(`${what}: no valid schemaVersion`);
  if (packVersion > SUPPORTED_PACK_VERSION) {
    return unsupported(`${what}: packVersion ${packVersion} is newer than this app understands (${SUPPORTED_PACK_VERSION})`);
  }
  if (schemaVersion > SUPPORTED_SCHEMA_VERSION) {
    return unsupported(`${what}: schemaVersion ${schemaVersion} is newer than this app understands (${SUPPORTED_SCHEMA_VERSION})`);
  }
  return ok({ packVersion, schemaVersion });
}

/**
 * Validates `GET /content/manifest.json`. Versions are checked first, so a manifest from a newer build, whatever
 * else changed in it, is `unsupported` and not `invalid`.
 */
export function parseRemoteManifest(raw: unknown): Parsed<RemoteManifest> {
  if (!isRecord(raw)) return invalid('manifest: not an object');
  const v = versions(raw, 'manifest');
  if (!v.ok) return v;
  if (typeof raw.contentVersion !== 'string' || raw.contentVersion === '') return invalid('manifest: no contentVersion');
  const core = entry(raw.core, 'manifest core', packFileName.core);
  if (!core.ok) return core;
  const lexicon = entry(raw.lexicon, 'manifest lexicon', packFileName.lexicon);
  if (!lexicon.ok) return lexicon;
  if (!isRecord(raw.units)) return invalid('manifest: no units');
  const units: RemoteManifest['units'] = {};
  for (const [id, rawUnit] of Object.entries(raw.units)) {
    if (!UNIT_ID.test(id)) return invalid(`manifest: bad unit id ${id}`);
    const unit = entry(rawUnit, `manifest unit ${id}`, packFileName.unit(id));
    if (!unit.ok) return unit;
    const rawAudio = (rawUnit as Record<string, unknown>).audio;
    let audio: AudioEntry | null = null;
    if (rawAudio !== null && rawAudio !== undefined) {
      const a = audioEntry(rawAudio, `manifest audio ${id}`, id);
      if (!a.ok) return a;
      audio = a.value;
    }
    units[id] = { ...unit.value, audio };
  }
  const order = Array.isArray(raw.order) ? raw.order.filter((id): id is string => typeof id === 'string' && id in units) : Object.keys(units);
  return ok({
    packVersion: v.value.packVersion,
    schemaVersion: v.value.schemaVersion,
    contentVersion: raw.contentVersion,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : '',
    core: core.value,
    lexicon: lexicon.value,
    units,
    order,
  });
}

/** Validates the applied `manifest.json` read from disk. */
export function parseAppliedManifest(raw: unknown): Parsed<AppliedManifest> {
  if (!isRecord(raw)) return invalid('applied manifest: not an object');
  if (raw.format !== 1) return invalid(`applied manifest: unknown format ${String(raw.format)}`);
  const v = versions(raw, 'applied manifest');
  if (!v.ok) return v;
  if (typeof raw.contentVersion !== 'string') return invalid('applied manifest: no contentVersion');
  const out: AppliedManifest = {
    format: 1,
    packVersion: v.value.packVersion,
    schemaVersion: v.value.schemaVersion,
    contentVersion: raw.contentVersion,
    minAppVersion: typeof raw.minAppVersion === 'string' ? raw.minAppVersion : '',
    units: {},
    audio: {},
  };
  if (raw.core !== undefined) {
    const core = entry(raw.core, 'applied core', packFileName.core);
    if (!core.ok) return core;
    out.core = core.value;
  }
  if (raw.lexicon !== undefined) {
    const lexicon = entry(raw.lexicon, 'applied lexicon', packFileName.lexicon);
    if (!lexicon.ok) return lexicon;
    out.lexicon = lexicon.value;
  }
  for (const [slot, parse] of [
    ['units', (id: string, e: unknown) => entry(e, `applied unit ${id}`, packFileName.unit(id))],
    ['audio', (id: string, e: unknown) => audioEntry(e, `applied audio ${id}`, id)],
  ] as const) {
    const rawSlot = raw[slot];
    if (rawSlot === undefined) continue;
    if (!isRecord(rawSlot)) return invalid(`applied manifest: ${slot} is not an object`);
    for (const [id, e] of Object.entries(rawSlot)) {
      if (!UNIT_ID.test(id)) return invalid(`applied manifest: bad unit id ${id}`);
      const parsed = parse(id, e);
      if (!parsed.ok) return parsed;
      (out[slot] as Record<string, PackFileEntry>)[id] = parsed.value;
    }
  }
  return ok(out);
}

export const emptySlots = (): SlotState => ({ units: {}, audio: {} });

/**
 * The bundled content described as slots: what the app already has without downloading. `manifest` is the manifest
 * of the build the bundled `course.json` came from; only the units that are really bundled count.
 */
export function baselineFromManifest(manifest: RemoteManifest, bundledUnitIds: readonly string[]): SlotState {
  const out: SlotState = { core: manifest.core, lexicon: manifest.lexicon, units: {}, audio: {} };
  for (const id of bundledUnitIds) {
    const unit = manifest.units[id];
    if (!unit) continue;
    out.units[id] = { file: unit.file, size: unit.size, sha256: unit.sha256 };
    if (unit.audio) out.audio[id] = unit.audio;
  }
  return out;
}

/** Same slots with the same hashes. */
export function slotsEqual(a: SlotState, b: SlotState): boolean {
  return diffSlots(a, b).changed === false;
}

export interface SlotDiff {
  core: boolean;
  lexicon: boolean;
  /** Units whose pack or audio differs, sorted. */
  units: string[];
  changed: boolean;
}

/** What differs between two states, by SHA-256. */
export function diffSlots(next: SlotState, prev: SlotState): SlotDiff {
  const core = next.core?.sha256 !== prev.core?.sha256;
  const lexicon = next.lexicon?.sha256 !== prev.lexicon?.sha256;
  const ids = new Set([...Object.keys(next.units), ...Object.keys(prev.units), ...Object.keys(next.audio), ...Object.keys(prev.audio)]);
  const units = [...ids]
    .filter((id) => next.units[id]?.sha256 !== prev.units[id]?.sha256 || next.audio[id]?.sha256 !== prev.audio[id]?.sha256)
    .sort();
  return { core, lexicon, units, changed: core || lexicon || units.length > 0 };
}

export type FetchKind = 'core' | 'lexicon' | 'unit' | 'audio';
export interface FetchItem {
  kind: FetchKind;
  /** Set for `unit` and `audio`. */
  unitId?: string;
  entry: PackFileEntry | AudioEntry;
}

export interface UpdatePlan {
  /** Files to download, in order: core, lexicon, unit packs, then audio bundles (the big ones last). */
  fetch: FetchItem[];
  /** The state after a successful run. Slots that are absent are served by the bundled content. */
  next: SlotState;
  /** Units that were asked for but the remote manifest does not have. */
  missingUnits: string[];
}

export interface PlanInput {
  remote: RemoteManifest;
  /** What is downloaded and still valid on disk. */
  applied: SlotState;
  /** The bundled content. */
  baseline: SlotState;
  /** Units to update. Default: the downloaded units plus the bundled ones. */
  unitIds?: readonly string[];
}

/**
 * One slot of the diff. `remote` is the server's file (absent: the server no longer has it). In order:
 *  1. the bundled copy already is the server's: use it, hold nothing (a downloaded copy becomes garbage);
 *  2. the downloaded copy already is the server's: keep it;
 *  3. otherwise fetch the server's.
 */
function decide<T extends PackFileEntry>(remote: T | null | undefined, applied: T | undefined, baseline: T | undefined): { next: T | undefined; fetch: boolean } {
  if (!remote) return { next: undefined, fetch: false };
  if (baseline && baseline.sha256 === remote.sha256) return { next: undefined, fetch: false };
  if (applied && applied.sha256 === remote.sha256) return { next: applied, fetch: false };
  return { next: remote, fetch: true };
}

/** Which files to fetch to bring `applied` up to `remote`, and what the applied state will be afterwards. */
export function planUpdate({ remote, applied, baseline, unitIds }: PlanInput): UpdatePlan {
  const wanted = new Set(unitIds ?? [...Object.keys(applied.units), ...Object.keys(applied.audio), ...Object.keys(baseline.units)]);
  const next = emptySlots();
  const jsonFetches: FetchItem[] = [];
  const audioFetches: FetchItem[] = [];

  const core = decide(remote.core, applied.core, baseline.core);
  if (core.next) next.core = core.next;
  if (core.fetch) jsonFetches.push({ kind: 'core', entry: remote.core });
  const lexicon = decide(remote.lexicon, applied.lexicon, baseline.lexicon);
  if (lexicon.next) next.lexicon = lexicon.next;
  if (lexicon.fetch) jsonFetches.push({ kind: 'lexicon', entry: remote.lexicon });

  // Units the server has, in its course order first; ones it lists nowhere (none today) after.
  const remoteIds = [...new Set([...remote.order, ...Object.keys(remote.units)])];
  for (const id of remoteIds) {
    const r = remote.units[id];
    if (!r) continue;
    if (!wanted.has(id)) {
      // Not part of this update: keep whatever is downloaded for it.
      if (applied.units[id]) next.units[id] = applied.units[id];
      if (applied.audio[id]) next.audio[id] = applied.audio[id];
      continue;
    }
    const unit = decide({ file: r.file, size: r.size, sha256: r.sha256 }, applied.units[id], baseline.units[id]);
    if (unit.next) next.units[id] = unit.next;
    if (unit.fetch) jsonFetches.push({ kind: 'unit', unitId: id, entry: r });
    const audio = decide(r.audio, applied.audio[id], baseline.audio[id]);
    if (audio.next) next.audio[id] = audio.next;
    if (audio.fetch && r.audio) audioFetches.push({ kind: 'audio', unitId: id, entry: r.audio });
  }

  return {
    fetch: [...jsonFetches, ...audioFetches],
    next,
    missingUnits: [...wanted].filter((id) => !remote.units[id]).sort(),
  };
}

/** `apiBaseUrl` from the app config: an http(s) origin without a trailing slash, or '' (downloads disabled). */
export function normalizeBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const url = raw.trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+(?:\/\S*)?$/.test(url) ? url : '';
}
