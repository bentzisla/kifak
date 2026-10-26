// ADR 0015 §5b (Ben, 2026-10-23: "There's no Azure anymore"): every clip the course plays is an applied ElevenLabs take
// or one of the frozen legacy Azure clips of tools/tts-azure/azure-legacy.json, and that list only shrinks. The last two
// tests are the gate on the real course; the phone build runs them before Gradle.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadApplied } from '../tts-azure/eleven-only.mjs';
import { addedKeys, legacyGaps, legacyPath, loadLegacy, removeFromLegacy, shrinkLegacy, writeLegacy } from '../tts-azure/legacy.mjs';
import { coursePath, mp3Dir, repoRoot } from '../tts-azure/paths.mjs';
import { buildManifest } from '../tts-azure/walk.mjs';

const K = (n) => n.toString(16).padStart(16, '0');
const rows = (...keys) => keys.map((key) => ({ key }));

test('legacyGaps: a manifest key in no applied list and not legacy is uncovered', () => {
  const gaps = legacyGaps({
    manifest: rows(K(1), K(2), K(3), K(4)),
    have: new Set([K(1), K(2), K(4)]),
    applied: new Map([[K(1), 'eleven-u17.json']]),
    legacy: new Set([K(2)]),
  });
  // K(3) has no mp3, K(4) has one (an Azure clip made after the freeze): both need an ElevenLabs take.
  assert.deepEqual(gaps.uncovered, [K(3), K(4)]);
  assert.deepEqual(gaps.legacyApplied, []);
  assert.deepEqual(gaps.legacyGone, []);
  assert.deepEqual(gaps.legacySilent, []);
});

test('legacyGaps: legacy keys that were applied, left the manifest or lost their mp3 are reported', () => {
  const gaps = legacyGaps({
    manifest: rows(K(1), K(2)),
    have: new Set([K(1)]),
    applied: new Map([[K(1), 'eleven-u17.json']]),
    legacy: new Set([K(1), K(2), K(7)]),
  });
  assert.deepEqual(gaps, { uncovered: [], legacyApplied: [K(1)], legacyGone: [K(7)], legacySilent: [K(2)] });
});

test('shrinkLegacy keeps only legacy keys still in the manifest, with an mp3 and not applied; it never adds one', () => {
  const kept = shrinkLegacy({
    manifest: rows(K(1), K(2), K(3), K(5)),
    have: new Set([K(1), K(2), K(3), K(5)]),
    applied: new Map([[K(2), 'eleven-u17.json']]),
    legacy: new Set([K(1), K(2), K(4)]),
  });
  assert.deepEqual([...kept], [K(1)]);
});

test('removeFromLegacy and writeLegacy keep a sorted file; addedKeys finds growth', () => {
  const path = join(mkdtempSync(join(tmpdir(), 'legacy-')), 'azure-legacy.json');
  writeLegacy(new Set([K(3), K(1), K(2)]), path);
  assert.deepEqual(removeFromLegacy([K(2), K(9)], path), [K(2)]);
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')).keys, [K(1), K(3)]);
  assert.deepEqual(addedKeys(new Set([K(1)]), loadLegacy(path)), [K(3)]);
  writeFileSync(path, JSON.stringify({ keys: [] }));
  assert.equal(loadLegacy(path).size, 0);
});

test('gate: every clip is an applied ElevenLabs take or a legacy Azure clip, and the legacy list is exact', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const gaps = legacyGaps({ manifest: buildManifest(course), have, applied: loadApplied(), legacy: loadLegacy() });
  assert.deepEqual(gaps.uncovered, [], 'clips with no ElevenLabs take (no new Azure clip, ever: ADR 0015 §5b); run the flow in tools/tts-eleven/README.md (lines.mjs, pilot.mjs, page.mjs, apply.mjs)');
  assert.deepEqual(gaps.legacySilent, [], 'legacy Azure keys with no mp3 (silent): restore the file with git checkout');
  assert.deepEqual(gaps.legacyApplied, [], 'legacy keys an ElevenLabs take covers: run node tools/tts-azure/legacy.mjs --shrink');
  assert.deepEqual(gaps.legacyGone, [], 'legacy keys no longer in the manifest: run node tools/tts-azure/legacy.mjs --shrink');
});

/** origin/main's legacy list, or null when git, the ref or the file is not there (a fresh clone, the first PR). */
function baseLegacy() {
  try {
    const text = execFileSync('git', ['show', 'origin/main:tools/tts-azure/azure-legacy.json'], { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return new Set(JSON.parse(text).keys);
  } catch {
    return null;
  }
}

test('gate: the legacy list only shrinks (no key that origin/main does not list)', (t) => {
  const base = baseLegacy();
  if (!base) return t.skip('origin/main has no azure-legacy.json (or no git)');
  assert.deepEqual(addedKeys(base, loadLegacy(legacyPath)), [], 'keys added to azure-legacy.json: a new or changed line gets an ElevenLabs take instead (ADR 0015 §5b)');
});
