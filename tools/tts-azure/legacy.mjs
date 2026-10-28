#!/usr/bin/env node
// The Azure legacy list (ADR 0015 §5b, 2026-10-23: "There's no Azure anymore"). No clip is ever made with Azure again; the
// Azure clips that exist are frozen in azure-legacy.json, which may only shrink. Shared by generate.mjs, apply.mjs and the
// gate test tools/tts-eleven/azure-legacy.test.mjs. Dependency-free and pure, except the file helpers.
// Usage: node tools/tts-azure/legacy.mjs            report the gate's gaps on the real course (needs pnpm build-content)
//        node tools/tts-azure/legacy.mjs --shrink   also drop keys that were applied, left the manifest or lost their mp3
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const legacyPath = join(dirname(fileURLToPath(import.meta.url)), 'azure-legacy.json');

const NOTE =
  'ADR 0015 §5b: the keys of the Azure clips that exist (manifest keys with an mp3 and in no ElevenLabs applied list, frozen 2026-10-26). ' +
  'This list may only shrink: apply.mjs removes a key an ElevenLabs take replaces, `node tools/tts-azure/legacy.mjs --shrink` drops keys ' +
  'that left the manifest. Never add a key: a new or changed line gets an ElevenLabs take (tools/tts-eleven/README.md).';

/** The legacy keys of a file (`{ keys: [...] }`), or an empty set when there is none. */
export function loadLegacy(path = legacyPath) {
  if (!existsSync(path)) return new Set();
  return new Set(JSON.parse(readFileSync(path, 'utf8')).keys);
}

/** Writes the list sorted, one key per line. */
export function writeLegacy(keys, path = legacyPath) {
  writeFileSync(path, JSON.stringify({ note: NOTE, keys: [...keys].sort() }, null, 1) + '\n');
}

/** Removes `keys` from the list at `path` (no-op for keys not in it); returns the keys removed. */
export function removeFromLegacy(keys, path = legacyPath) {
  const legacy = loadLegacy(path);
  const removed = [...keys].filter((k) => legacy.delete(k));
  if (removed.length) writeLegacy(legacy, path);
  return removed;
}

/**
 * The gate (ADR 0015 §5b) over manifest rows, the keys with an mp3, the applied lists and the legacy list:
 *   uncovered: manifest keys in no applied list and not legacy (a new or changed line: silent, or an Azure clip made after
 *              the freeze) -> it needs an ElevenLabs take;
 *   legacyApplied: legacy keys an ElevenLabs take now covers -> drop them from the list;
 *   legacyGone: legacy keys no longer in the manifest -> drop them;
 *   legacySilent: legacy keys with no mp3 -> restore the file from git (or give the line an ElevenLabs take).
 */
export function legacyGaps({ manifest, have, applied, legacy }) {
  const keys = new Set(manifest.map((r) => r.key));
  return {
    uncovered: [...keys].filter((k) => !applied.has(k) && !legacy.has(k)).sort(),
    legacyApplied: [...legacy].filter((k) => applied.has(k)).sort(),
    legacyGone: [...legacy].filter((k) => !keys.has(k)).sort(),
    legacySilent: [...legacy].filter((k) => keys.has(k) && !applied.has(k) && !have.has(k)).sort(),
  };
}

/** What `--shrink` keeps: legacy keys still in the manifest, with an mp3, in no applied list. It never adds a key. */
export function shrinkLegacy({ manifest, have, applied, legacy }) {
  const keys = new Set(manifest.map((r) => r.key));
  return new Set([...legacy].filter((k) => keys.has(k) && have.has(k) && !applied.has(k)));
}

/** Keys of `next` that `base` does not have: a list may only shrink, so any is a violation. */
export const addedKeys = (base, next) => [...next].filter((k) => !base.has(k)).sort();

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { coursePath, mp3Dir } = await import('./paths.mjs');
  const { buildManifest } = await import('./walk.mjs');
  const { loadApplied } = await import('./eleven-only.mjs');
  const { readdirSync } = await import('node:fs');
  if (!existsSync(coursePath)) {
    console.error('generated/content/course.json not found: run `pnpm build-content` first.');
    process.exit(1);
  }
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const manifest = buildManifest(course);
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const applied = loadApplied();
  const legacy = loadLegacy();
  const gaps = legacyGaps({ manifest, have, applied, legacy });
  if (process.argv.includes('--shrink')) {
    const kept = shrinkLegacy({ manifest, have, applied, legacy });
    writeLegacy(kept);
    console.log(`azure-legacy.json: ${legacy.size} -> ${kept.size} keys`);
  }
  console.log(`${legacy.size} legacy Azure keys, ${applied.size} ElevenLabs keys, ${manifest.length} manifest rows`);
  for (const [name, list] of Object.entries(gaps)) if (list.length) console.log(`${name} (${list.length}): ${list.join(' ')}`);
  if (gaps.uncovered.length) console.log('uncovered keys need an ElevenLabs take: tools/tts-eleven/README.md (lines.mjs -> pilot.mjs -> page.mjs -> apply.mjs)');
}
