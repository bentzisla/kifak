import { CLIP_KEY } from './manifest';
import type { SlotState } from './types';

/*
 * Bookkeeping of the downloaded clips (`documentDirectory/content/audio/<ttsKey>.mp3`) and the garbage collection
 * of everything the applied manifest no longer references. Pure: the store feeds it the directory listings.
 *
 * One clip can belong to several units (the builder puts a clip into every unit whose lessons use it), so the index
 * `audio-index.json` maps each key to the units that need it. A clip may only be deleted when no unit needs it.
 */

/** ttsKey -> ids of the units whose audio bundle contains the clip (sorted, never empty). */
export type ClipIndex = Record<string, string[]>;

export const CLIP_INDEX_FORMAT = 1;

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Reads `audio-index.json`. Garbage in, empty index out; single bad entries are dropped. */
export function parseClipIndex(raw: unknown): ClipIndex {
  if (!isRecord(raw) || raw.format !== CLIP_INDEX_FORMAT || !isRecord(raw.clips)) return {};
  const out: ClipIndex = {};
  for (const [key, units] of Object.entries(raw.clips)) {
    if (!CLIP_KEY.test(key) || !Array.isArray(units)) continue;
    const ids = [...new Set(units.filter((u): u is string => typeof u === 'string' && u !== ''))].sort();
    if (ids.length > 0) out[key] = ids;
  }
  return out;
}

/** The text of `audio-index.json`, keys sorted so the file only changes when the content does. */
export function serializeClipIndex(index: ClipIndex): string {
  const clips: ClipIndex = {};
  for (const key of Object.keys(index).sort()) clips[key] = index[key]!;
  return JSON.stringify({ format: CLIP_INDEX_FORMAT, clips });
}

/** Sets which clips unit `unitId` needs: it is removed from every other clip and added to `keys`. */
export function withUnitClips(index: ClipIndex, unitId: string, keys: Iterable<string>): ClipIndex {
  const out: ClipIndex = {};
  for (const [key, units] of Object.entries(index)) {
    const rest = units.filter((u) => u !== unitId);
    if (rest.length > 0) out[key] = rest;
  }
  for (const key of keys) out[key] = [...new Set([...(out[key] ?? []), unitId])].sort();
  return out;
}

/** Forgets every unit that is not in `keep` (its audio bundle is no longer applied). */
export function keepUnitsOnly(index: ClipIndex, keep: ReadonlySet<string>): ClipIndex {
  const out: ClipIndex = {};
  for (const [key, units] of Object.entries(index)) {
    const rest = units.filter((u) => keep.has(u));
    if (rest.length > 0) out[key] = rest;
  }
  return out;
}

/** Unit ids that have at least one clip in the index. */
export function indexedUnits(index: ClipIndex): Set<string> {
  return new Set(Object.values(index).flat());
}

/** The keys that have a clip on disk, as far as the index knows. */
export function indexedKeys(index: ClipIndex): Set<string> {
  return new Set(Object.keys(index));
}

/** What is on disk, as plain file names (no directories). */
export interface PresentFiles {
  /** Names in `content/` itself. */
  root: string[];
  /** Names in `content/units/`. */
  units: string[];
  /** Names in `content/audio/`. */
  audio: string[];
}

/**
 * Paths (relative to `content/`) to delete: pack files the applied state does not reference, and clips that no
 * applied unit's audio needs. Anything else in the root (`manifest.json`, `audio-index.json`, ...) is left alone;
 * anything in `units/` or `audio/` that is not a referenced file is garbage, including `.part` leftovers.
 */
export function selectGarbage(applied: SlotState, index: ClipIndex, present: PresentFiles): string[] {
  const keepPacks = new Set<string>();
  if (applied.core) keepPacks.add(applied.core.file);
  if (applied.lexicon) keepPacks.add(applied.lexicon.file);
  for (const e of Object.values(applied.units)) keepPacks.add(e.file);

  const appliedAudio = new Set(Object.keys(applied.audio));
  const keepClips = new Set<string>();
  for (const [key, units] of Object.entries(index)) if (units.some((u) => appliedAudio.has(u))) keepClips.add(`${key}.mp3`);

  const garbage: string[] = [];
  for (const name of present.root) {
    if ((name.startsWith('core.') || name.startsWith('lexicon.')) && !keepPacks.has(name)) garbage.push(name);
  }
  for (const name of present.units) if (!keepPacks.has(`units/${name}`)) garbage.push(`units/${name}`);
  for (const name of present.audio) if (!keepClips.has(name)) garbage.push(`audio/${name}`);
  return garbage.sort();
}
