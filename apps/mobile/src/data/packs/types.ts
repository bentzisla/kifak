import type { CourseBundle } from '@app/content-schema';

/**
 * Wire types of the downloadable content packs (ADR 0007 §4, docs/plans/2026-10-next-level.md §3.4).
 *
 * Hand-written mirror of tools/build-packs/src/packs.ts (that file imports Node modules, so the app cannot import
 * it). `contract.test.ts` builds real packs with the tool and runs them through this app code, so a change on one
 * side that the other does not follow fails a test.
 */

/** The `schemaVersion` of the manifest (shape of the `CourseBundle` inside the packs) this app understands. */
export const SUPPORTED_SCHEMA_VERSION = 9; // 9: a story with more than two speakers (ADR 0032 §3); 8: dialogue line `open` (an unscripted checkpoint turn, I44); 7: Unit.readingDrill + newLetters (ADR 0025); 6: dialogue userTask "say" (ADR 0021); 5: Unit.characterVoices (ADR 0015 §1a)
/** The `packVersion` (pack file wrappers and manifest) this app understands. */
export const SUPPORTED_PACK_VERSION = 1;

export interface PackFileEntry {
  /** Path relative to `/content/`, e.g. `units/u03.0123456789abcdef.json`. */
  file: string;
  size: number;
  /** Full SHA-256, lowercase hex. */
  sha256: string;
}
export interface AudioEntry extends PackFileEntry {
  /** Number of clips in the bundle. */
  clips: number;
}

/** `GET /content/manifest.json`. */
export interface RemoteManifest {
  packVersion: number;
  schemaVersion: number;
  contentVersion: string;
  minAppVersion: string;
  core: PackFileEntry;
  lexicon: PackFileEntry;
  units: Record<string, PackFileEntry & { audio: AudioEntry | null }>;
  /** Course order of the units that have content. */
  order: string[];
}

export type CourseUnit = CourseBundle['units'][number];

/** `core.<hash>.json`: everything of a `CourseBundle` that is neither the lexicon nor a unit. */
export interface CorePack {
  packVersion: number;
  course: CourseBundle['course'];
  characters: CourseBundle['characters'];
  version: CourseBundle['version'];
  /** ADR 0036 §2: the speaking goals; absent from packs built before them. */
  speakingGoals?: CourseBundle['speakingGoals'];
}
/** `lexicon.<hash>.json`. */
export interface LexiconPack {
  packVersion: number;
  lexicon: CourseBundle['lexicon'];
}
/** `units/<unitId>.<hash>.json`. */
export interface UnitPack {
  packVersion: number;
  unit: CourseUnit;
}

/** Downloaded packs as read from disk, input of `assembleCourse`. */
export interface LoadedPacks {
  core?: CorePack;
  lexicon?: LexiconPack;
  units: UnitPack[];
  /** `schemaVersion` of the manifest the packs were applied from; a newer one than the app understands rejects them all. */
  schemaVersion?: number;
}

/**
 * The slots that hold downloaded content. A slot that is absent is served by the bundled content. The same shape
 * describes the bundled content (the "baseline", see `baselineFromManifest`), so "is this slot current" is one
 * comparison of SHA-256 values.
 */
export interface SlotState {
  core?: PackFileEntry;
  lexicon?: PackFileEntry;
  /** unit id -> the unit pack. */
  units: Record<string, PackFileEntry>;
  /** unit id -> the audio bundle whose clips were extracted to `audio/<ttsKey>.mp3`. */
  audio: Record<string, AudioEntry>;
}

/** `documentDirectory/content/manifest.json`: the last fully applied state. */
export interface AppliedManifest extends SlotState {
  /** Version of this file's own format. */
  format: 1;
  packVersion: number;
  schemaVersion: number;
  /** `contentVersion` of the remote manifest it was applied from. Informational. */
  contentVersion: string;
  /**
   * `minAppVersion` of the remote manifest it was applied from: the app version those packs were built with. Packs
   * built for an OLDER app than the running one are ignored (`packsOlderThanApp`). Absent in files written before
   * 1.8.0, which counts as the oldest.
   */
  minAppVersion?: string;
}

/** Why an update did not happen or did not finish. Matches the `lastError` values of docs/screens/offline-storage.md. */
export type UpdateError = 'disabled' | 'network' | 'server' | 'verify' | 'unsupported' | 'storage';

export interface UpdateOptions {
  /**
   * Units to bring up to date. Default: the units already downloaded plus the units of the bundled course
   * ("update what we have"). Units named here that are not downloaded yet are downloaded.
   */
  unitIds?: string[];
}

export interface UpdateSummary {
  /** `updated`: the applied state changed (call `loadLocalPacks` + `applyPacks`). */
  status: 'updated' | 'up-to-date' | 'skipped' | 'failed';
  error?: UpdateError;
  message?: string;
  /** `contentVersion` of the manifest that was fetched. */
  contentVersion?: string;
  /** Pack files and audio bundles fetched (not counting files that were already on disk and valid). */
  downloaded: string[];
  downloadedBytes: number;
  /** Unit ids whose pack or audio changed. */
  units: string[];
  /** Units named in `unitIds` that the server's manifest does not have. */
  missingUnits?: string[];
  /** Every unit the server's manifest has a pack for (course order). Set whenever the manifest was fetched. */
  serverUnits?: string[];
  /** Files and clips deleted by the garbage collection. */
  removed: number;
  /** The manifest was built for an older app than this one: only the units the app does not bundle were taken from it. */
  ignoredOlder?: boolean;
}

/** Everything `loadLocalPacks` returns. */
export interface LocalContent extends LoadedPacks {
  applied: AppliedManifest | null;
  /** ttsKeys that have a downloaded clip. */
  clipKeys: Set<string>;
  /** Why downloaded packs were ignored (empty when all is well). */
  problems: string[];
}
