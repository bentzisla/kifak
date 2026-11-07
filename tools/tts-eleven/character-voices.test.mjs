// ADR 0015 §1a on the real course: a `characterVoices` unit keys its characters' and narrators' lines by `char:<id>`,
// and nothing outside such units changes key (released and recorded units keep their audio).
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { coursePath } from '../tts-azure/paths.mjs';
import { buildManifest } from '../tts-azure/walk.mjs';
import { rowUnits } from '../tts-azure/eleven-only.mjs';
import { buildLines } from './lines.mjs';

const skip = !existsSync(coursePath) && 'run pnpm build-content first';
const load = () => JSON.parse(readFileSync(coursePath, 'utf8'));

test('u27 and later opt in, u01-u26 do not (Section 0 may: its minimal pairs have a third voice)', { skip }, () => {
  const course = load();
  const on = course.units.filter((u) => u.characterVoices && u.section !== 0).map((u) => u.id);
  assert.deepEqual(on, ['u27', 'u28', 'u29', 'u30', 'u31', 'u32', 'u33'].filter((id) => course.units.some((u) => u.id === id)));
});

test('the flag changes no key of a unit without it (the same keys as with every flag removed)', { skip }, () => {
  const course = load();
  const on = new Set(course.units.filter((u) => u.characterVoices).map((u) => u.id));
  const stripped = { ...course, units: course.units.map(({ characterVoices: _cv, ...u }) => u) };
  const outside = (manifest) =>
    manifest
      .filter((r) => [...rowUnits(r, course.lexicon)].some((u) => !on.has(u)))
      .map((r) => r.key)
      .sort();
  const real = buildManifest(course);
  assert.deepEqual(outside(real), outside(buildManifest(stripped)));
  const leaked = real.filter((r) => r.voice.startsWith('char:') && [...rowUnits(r, course.lexicon)].some((u) => !on.has(u)));
  assert.deepEqual(leaked.map((r) => `${r.key} ${r.sources.join(',')}`), []);
});

test('in a characterVoices unit every character line has its own voice; two women (u27) or two men (u29) never share one', { skip }, () => {
  const course = load();
  const manifest = buildManifest(course);
  const genderOf = new Map(course.characters.map((c) => [c.id, c.gender]));
  for (const unit of course.units.filter((u) => u.characterVoices)) {
    const rows = manifest.filter((r) => r.voice.startsWith('char:') && rowUnits(r, course.lexicon).has(unit.id));
    for (const r of rows) assert.equal(r.voice, `char:${r.speaker}`, r.key);
    const speakers = new Set(rows.map((r) => r.speaker));
    for (const sp of speakers) assert.ok(sp === 'narrator' || genderOf.get(sp) === 'm' || genderOf.get(sp) === 'f', sp);
  }
  const speakersOf = (id) => new Set(manifest.filter((r) => r.speaker && rowUnits(r, course.lexicon).has(id)).map((r) => r.speaker));
  if (course.units.some((u) => u.id === 'u27')) assert.ok(speakersOf('u27').has('samira') && speakersOf('u27').has('judy'));
  if (course.units.some((u) => u.id === 'u29')) assert.ok(speakersOf('u29').has('karim') && speakersOf('u29').has('abu_samir'));
});

test('lines.mjs gives a character-voice row the same speaker as the manifest', { skip }, () => {
  const course = load();
  const bySpeaker = new Map(buildManifest(course).filter((r) => r.speaker).map((r) => [r.key, r.speaker]));
  for (const unit of course.units.filter((u) => u.characterVoices)) {
    for (const l of buildLines(course, unit.id)) assert.equal(l.speaker, bySpeaker.get(l.key), `${unit.id} ${l.key}`);
  }
});
