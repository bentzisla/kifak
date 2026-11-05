// Which clips Azure may make, revoice or delete, given the ElevenLabs applied lists (ADR 0015). Shared by generate.mjs
// and the tests in tools/tts-eleven. Dependency-free and pure, except loadApplied (reads tools/tts-eleven/applied).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appliedDir } from './paths.mjs';

/**
 * From this unit on, a clip is ElevenLabs only: Azure never makes it, not even as the first clip of a new line
 * (ADR 0015 as amended on 2026-10-20: Section 4, u25-u32, and every later unit get no Azure audio).
 */
export const ELEVEN_ONLY_FROM_UNIT = 25;

// u05, or a reading unit r01 (ADR 0025).
const UNIT_ID = /(?:^|[^A-Za-z0-9_])([ur]\d+)(?![A-Za-z0-9_])/;

/**
 * The unit a manifest `source` points at, or undefined (same rule as unitOfSource in tools/build-packs/src/packs.ts):
 * `lexicon:<itemId>` -> the unit of the item's `introducedIn` ("u25.l2" -> u25); anything else ("u25.l2#10:tile_build",
 * "u25:checkpoint", "u25:grammarTip") -> the unit id it contains.
 */
export function unitOfSource(source, lexicon) {
  if (source.startsWith('lexicon:')) {
    const item = lexicon[source.slice('lexicon:'.length)];
    return item ? UNIT_ID.exec(String(item.introducedIn ?? ''))?.[1] : undefined;
  }
  return UNIT_ID.exec(source)?.[1];
}

// The reading units (r01-r06, ADR 0025 §9) were never Azure either.
export const isElevenOnlyUnit = (unitId) =>
  typeof unitId === 'string' && (/^r\d+$/.test(unitId) || (/^u\d+$/.test(unitId) && Number(unitId.slice(1)) >= ELEVEN_ONLY_FROM_UNIT));

/** Every unit a manifest row's sources point at. */
export const rowUnits = (row, lexicon) => new Set(row.sources.map((s) => unitOfSource(s, lexicon)).filter(Boolean));

/**
 * A row is ElevenLabs only when any of its sources is in a unit >= ELEVEN_ONLY_FROM_UNIT. A key shared with an earlier
 * unit (same text and voice) counts too: the later unit plays that very file, so it must be ElevenLabs as well.
 */
export const isElevenOnly = (row, lexicon) => [...rowUnits(row, lexicon)].some(isElevenOnlyUnit);

/** key -> applied-list file name, from every tools/tts-eleven/applied/*.json. */
export function loadApplied(dir = appliedDir) {
  const applied = new Map();
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    for (const row of JSON.parse(readFileSync(join(dir, f), 'utf8'))) applied.set(row.key, f);
  }
  return applied;
}

/** Units whose audio is ElevenLabs: a whole-unit list (`eleven-u17.json`, not `eleven-u15l5.json`) or unit >= 25. */
export function elevenUnits(applied, unitIds) {
  const units = new Set([...applied.values()].map((f) => /^eleven-([ur]\d+)\.json$/.exec(f)?.[1]).filter(Boolean));
  for (const u of unitIds) if (isElevenOnlyUnit(u)) units.add(u);
  return units;
}

/**
 * What one generate.mjs run may do.
 * @param manifest rows of manifest.json
 * @param have Set of keys with an mp3 on disk
 * @param applied Map key -> applied-list file (loadApplied)
 * @param lexicon course.lexicon (for `lexicon:` sources)
 * @param revoice (row) => true when a --revoice-* flag asks for this row
 * @returns {{ synthesize, waiting, revoiceSkipped, appliedMissing, unapplied }}
 *   synthesize: rows Azure makes (missing, or revoiced), never an ElevenLabs-only row nor an applied key;
 *   waiting: ElevenLabs-only rows in no applied list (silent or not yet ElevenLabs: they wait for a take);
 *   revoiceSkipped: rows a --revoice-* flag matched but that are applied or ElevenLabs only;
 *   appliedMissing: applied keys with no mp3 (restore the file from git, Azure must not fill it);
 *   unapplied: Map unit -> keys of an ElevenLabs unit (elevenUnits) that are in no applied list.
 */
export function planGenerate({ manifest, have, applied, lexicon, revoice = () => false, limit = Infinity }) {
  const synthesize = [];
  const waiting = [];
  const revoiceSkipped = [];
  const appliedMissing = [];
  const unapplied = new Map();
  const moved = elevenUnits(applied, manifest.flatMap((r) => [...rowUnits(r, lexicon)]));
  for (const row of manifest) {
    const isApplied = applied.has(row.key);
    const only = isElevenOnly(row, lexicon);
    if (only && !isApplied) waiting.push(row);
    for (const u of rowUnits(row, lexicon)) {
      if (moved.has(u) && !isApplied) (unapplied.get(u) ?? unapplied.set(u, []).get(u)).push(row.key);
    }
    const missing = !have.has(row.key);
    if (isApplied || only) {
      if (missing && isApplied) appliedMissing.push(row);
      else if (!missing && revoice(row)) revoiceSkipped.push(row);
      continue;
    }
    if (missing || revoice(row)) synthesize.push(row);
  }
  return { synthesize: synthesize.slice(0, limit), waiting, revoiceSkipped, appliedMissing, unapplied: new Map([...unapplied].sort()) };
}

/** The mp3 file names --prune deletes: a clip key no longer in the manifest, never a key in an applied list. */
export function pruneList({ names, manifest, applied }) {
  const keep = new Set(manifest.map((r) => r.key));
  return names.filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n) && !keep.has(n.slice(0, -4)) && !applied.has(n.slice(0, -4)));
}

/**
 * The merge gate: ElevenLabs-only rows whose clip is missing (`silent`) or not in an applied list (`notApplied`, an Azure
 * or unrecorded file). Both must be empty before a unit >= ELEVEN_ONLY_FROM_UNIT ships.
 */
export function elevenOnlyGaps({ manifest, have, applied, lexicon }) {
  const rows = manifest.filter((r) => isElevenOnly(r, lexicon));
  return {
    silent: rows.filter((r) => !have.has(r.key)).map((r) => r.key),
    notApplied: rows.filter((r) => !applied.has(r.key)).map((r) => r.key),
  };
}
