// ADR 0031 §1 (reuse.mjs): the shipped lines of earlier units a new unit can reuse, by voice.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { coursePath, mp3Dir } from '../tts-azure/paths.mjs';
import { buildManifest } from '../tts-azure/walk.mjs';
import { unitOfSource } from '../tts-azure/eleven-only.mjs';
import { reusable } from './reuse.mjs';

test('reusable: only clips with an mp3 that a unit before the given one plays, character lines under their character', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const manifest = new Map(buildManifest(course).map((r) => [r.key, r]));
  const rows = reusable(course, 'u28', have);
  assert.ok(rows.length > 1000);
  for (const r of rows) {
    const m = manifest.get(r.key);
    assert.ok(m && have.has(r.key), r.key);
    assert.ok(m.sources.some((s) => Number(unitOfSource(s, course.lexicon)?.slice(1)) < 28), `${r.key} is played before u28`);
    assert.equal(r.voice, m.speaker ?? r.voice);
  }
  // u27's characters have their own voices: their lines appear for u28, and not for u27 itself.
  const u27 = (list) => list.filter((r) => r.source.startsWith('u27.') && !['m', 'f'].includes(r.voice)).length;
  assert.ok(u27(rows) > 0);
  assert.equal(u27(reusable(course, 'u27', have)), 0);
  assert.equal(reusable(course, 'u28', new Set()).length, 0);
  assert.throws(() => reusable(course, 'r01', have), /unit id like u34/);
});
