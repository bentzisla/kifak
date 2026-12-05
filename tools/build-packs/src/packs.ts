import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { CourseBundle } from "@app/content-schema";
import { encodeAudioBundle } from "./audio-bundle";

/**
 * Downloadable content packs (ADR 0007 §4, docs/plans/2026-10-next-level.md §3.4), emitted next to course.json:
 *
 *   manifest.json
 *   core.<hash>.json                 (course structure, characters and bundle version: lets a NEW unit reach an installed app)
 *   lexicon.<hash>.json
 *   units/<unitId>.<hash>.json
 *   audio/<unitId>.<hash>.bin        (container: see audio-bundle.ts)
 *
 * `<hash>` = first 16 hex chars of the SHA-256 of the file's bytes, so every file is immutable and the same
 * content always yields byte-identical files (no timestamps; key order is the one course.json already has).
 */

/** Version of the pack file wrappers (the `packVersion` field of the core, lexicon and unit packs) and of the manifest. */
export const PACK_VERSION = 1;
/** Version of the `CourseBundle` shape inside the packs. Bump when an app that knows N cannot read N+1. */
// 5: `Unit.characterVoices` (ADR 0015 §1a): an older app would key those lines by gender and play nothing.
// 6: dialogue `userTask: "say"` + `alsoAccept` (ADR 0021): an older app would show the hidden line as a `speak` line.
// 7: `Unit.readingDrill` + `Unit.newLetters` (ADR 0025): an older app would show a reading drill's transliteration and
//    give the answer away.
// 8: dialogue line `open` (an unscripted checkpoint turn, I44).
// 9: a story with more than two speakers (ADR 0032 §3): an older player gives only two characters a face and a side.
export const CONTENT_SCHEMA_VERSION = 9;

/** The part of a tools/tts-azure/manifest.json row this build needs. */
export interface TtsManifestRow {
  key: string;
  sources: string[];
}

export interface PackFileEntry {
  /** Path relative to the packs root, as served under `/content/`. */
  file: string;
  size: number;
  /** Full SHA-256, lowercase hex. */
  sha256: string;
}

/**
 * `core.<hash>.json`: everything of a `CourseBundle` that is neither the lexicon nor a unit, so a downloaded
 * core replaces `course` (sections, so new units appear in the path), `characters` and `version` in the app.
 */
export interface CorePack {
  packVersion: number;
  course: CourseBundle["course"];
  characters: CourseBundle["characters"];
  version: CourseBundle["version"];
  /** ADR 0036 §2: the speaking goals, so goals for units that arrive as packs arrive with them. Older apps ignore the key. */
  speakingGoals?: CourseBundle["speakingGoals"];
}

export interface PackManifest {
  packVersion: number;
  schemaVersion: number;
  contentVersion: string;
  /**
   * Despite the name, NOT "the oldest app that can read these packs" (that is `schemaVersion`): it is the version of
   * the app the packs were built WITH (apps/mobile app config `version`). The app compares it with its own version and
   * ignores packs built for an older app, because its bundled content is newer. Renaming it would break the app's
   * manifest reader (apps/mobile/src/data/packs/manifest.ts), so the name stays.
   */
  minAppVersion: string;
  core: PackFileEntry;
  lexicon: PackFileEntry;
  units: Record<string, PackFileEntry & { audio: (PackFileEntry & { clips: number }) | null }>;
  /** Course order (sections, then units) of the units that have content. */
  order: string[];
}

export interface BuildPacksInput {
  bundle: CourseBundle;
  ttsRows: TtsManifestRow[];
  /** The mp3 bytes of a clip key, or undefined when there is no such file. */
  readClip: (key: string) => Uint8Array | undefined;
  /** The app version these packs are built with; written to the manifest as `minAppVersion` (see PackManifest). */
  minAppVersion: string;
}

export interface BuiltPacks {
  manifest: PackManifest;
  /** Every file of the packs directory (including manifest.json), by path relative to it. */
  files: Map<string, Uint8Array>;
  /** TTS manifest keys with no mp3 (sorted). Left out of the bundles. */
  missing: string[];
  /** Clips whose sources name no unit that has content (sorted). Left out of the bundles. */
  unassigned: string[];
}

// u05, or a reading unit r01 (ADR 0025).
const UNIT_ID = /(?:^|[^A-Za-z0-9_])([ur]\d+)(?![A-Za-z0-9_])/;

/**
 * The unit a TTS manifest `source` points at, or undefined.
 *  - `lexicon:<itemId>` -> the unit of the item's `introducedIn` ("u03.l2" -> u03)
 *  - anything else ("u12.l2#10:tile_build", "u08:checkpoint", "u07:grammarTip") -> the unit id it contains
 */
export function unitOfSource(source: string, lexicon: CourseBundle["lexicon"]): string | undefined {
  if (source.startsWith("lexicon:")) {
    const item = lexicon[source.slice("lexicon:".length)];
    return item ? UNIT_ID.exec(item.introducedIn)?.[1] : undefined;
  }
  return UNIT_ID.exec(source)?.[1];
}

const text = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "utf8"));
const sha256Hex = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");
const shortHash = (sha256: string): string => sha256.slice(0, 16);

export function buildPacks({ bundle, ttsRows, readClip, minAppVersion }: BuildPacksInput): BuiltPacks {
  const files = new Map<string, Uint8Array>();
  const addFile = (path: string, bytes: Uint8Array): PackFileEntry => {
    const sha256 = sha256Hex(bytes);
    return { file: path.replace("<hash>", shortHash(sha256)), size: bytes.length, sha256 };
  };
  const put = (path: string, bytes: Uint8Array): PackFileEntry => {
    const entry = addFile(path, bytes);
    files.set(entry.file, bytes);
    return entry;
  };

  // Which clips each unit needs: a row belongs to every unit its sources name, so a unit is playable offline on its own.
  const unitIds = new Set(bundle.units.map((u) => u.id));
  const clipsByUnit = new Map<string, Map<string, Uint8Array>>();
  const missing: string[] = [];
  const unassigned: string[] = [];
  const seen = new Set<string>();
  for (const row of ttsRows) {
    if (seen.has(row.key)) continue;
    seen.add(row.key);
    const bytes = readClip(row.key);
    if (!bytes) {
      missing.push(row.key);
      continue;
    }
    const units = new Set<string>();
    for (const source of row.sources) {
      const unit = unitOfSource(source, bundle.lexicon);
      if (unit && unitIds.has(unit)) units.add(unit);
    }
    if (units.size === 0) unassigned.push(row.key);
    for (const unit of units) {
      let clips = clipsByUnit.get(unit);
      if (!clips) clipsByUnit.set(unit, (clips = new Map()));
      clips.set(row.key, bytes);
    }
  }

  const corePack: CorePack = {
    packVersion: PACK_VERSION,
    course: bundle.course,
    characters: bundle.characters,
    version: bundle.version,
    ...(bundle.speakingGoals ? { speakingGoals: bundle.speakingGoals } : {}),
  };
  const core = put("core.<hash>.json", text(JSON.stringify(corePack)));
  const lexicon = put("lexicon.<hash>.json", text(JSON.stringify({ packVersion: PACK_VERSION, lexicon: bundle.lexicon })));

  const units: PackManifest["units"] = {};
  const order: string[] = [];
  const versionLines = [`core ${core.sha256}`, `lexicon ${lexicon.sha256}`];
  for (const unit of bundle.units) {
    const entry = put(`units/${unit.id}.<hash>.json`, text(JSON.stringify({ packVersion: PACK_VERSION, unit })));
    versionLines.push(`unit ${unit.id} ${entry.sha256}`);
    const clips = clipsByUnit.get(unit.id);
    let audio: PackManifest["units"][string]["audio"] = null;
    if (clips && clips.size > 0) {
      const a = put(`audio/${unit.id}.<hash>.bin`, encodeAudioBundle(clips));
      audio = { ...a, clips: clips.size };
      versionLines.push(`audio ${unit.id} ${a.sha256}`);
    }
    units[unit.id] = { ...entry, audio };
    order.push(unit.id);
  }

  const manifest: PackManifest = {
    packVersion: PACK_VERSION,
    schemaVersion: CONTENT_SCHEMA_VERSION,
    contentVersion: shortHash(sha256Hex(text(versionLines.join("\n")))),
    minAppVersion,
    core,
    lexicon,
    units,
    order,
  };
  files.set("manifest.json", text(`${JSON.stringify(manifest, null, 2)}\n`));

  return { manifest, files, missing: missing.sort(), unassigned: unassigned.sort() };
}

/**
 * Writes the packs to `outDir`, replacing it: everything is written to a temp sibling directory first and
 * swapped in with renames, so stale files never survive and a failed run leaves the old packs untouched.
 */
export function writePacks(built: BuiltPacks, outDir: string): void {
  const dir = resolve(outDir);
  const tmp = `${dir}.tmp-${process.pid}`;
  const old = `${dir}.old-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  rmSync(old, { recursive: true, force: true });
  try {
    mkdirSync(tmp, { recursive: true });
    for (const [path, bytes] of built.files) {
      const dest = join(tmp, path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes);
    }
    const hadOld = existsSync(dir);
    if (hadOld) renameSync(dir, old);
    try {
      renameSync(tmp, dir);
    } catch (e) {
      if (hadOld) renameSync(old, dir);
      throw e;
    }
    try {
      rmSync(old, { recursive: true, force: true });
    } catch (e) {
      // The new packs are in place; a leftover directory (a file locked on Windows) must not fail the build.
      console.warn(`build-packs: could not remove ${old} (${(e as Error).message}); delete it by hand.`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** One line for the build log: units, total size and clips that have no mp3. */
export function packsSummary(built: BuiltPacks): string {
  let bytes = 0;
  for (const b of built.files.values()) bytes += b.length;
  const clips = Object.values(built.manifest.units).reduce((n, u) => n + (u.audio?.clips ?? 0), 0);
  return (
    `packs: ${built.manifest.order.length} units, ${built.files.size} files, ${(bytes / 1e6).toFixed(1)} MB, ` +
    `${clips} clips, ${built.missing.length} missing clips`
  );
}
