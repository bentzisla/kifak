// voice-map.mjs and voices.json (ADR 0015 §1a): which ElevenLabs voice pilot.mjs, retake.mjs and apply.mjs use per line.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { coursePath } from '../tts-azure/paths.mjs';
import { applyTakes } from './apply.mjs';
import { buildLines } from './lines.mjs';
import { loadVoiceMap, splitPending, voiceForLine, voiceName } from './voice-map.mjs';

const HADI = 'IYnFszSKzmym2OstwHS0';
const SALMA = 'a1KZUXKFVFDOb33I1uqr';
const map = {
  defaults: { m: { id: HADI, name: 'Hadi N' }, f: { id: SALMA, name: 'Salma' } },
  characters: {
    shir: { id: 'jAAHNNqlbAX9iWjJPEtE', name: 'Sara', gender: 'f' },
    newcomer: { id: SALMA, name: 'Salma', gender: 'f', pending: true },
  },
};

test('voices.json: ADR 0015 §1 defaults and Ben\'s choices of 2026-10-23, none pending', () => {
  const real = loadVoiceMap();
  assert.deepEqual(real.defaults, { m: { id: HADI, name: 'Hadi N' }, f: { id: SALMA, name: 'Salma' } });
  assert.equal(real.characters.samira.id, SALMA);
  assert.equal(real.characters.karim.id, HADI);
  assert.equal(real.characters.majd.id, 'jN2L0WufWIAXnexEWTfh');
  assert.equal(real.characters.narrator.id, 'rFDdsCQRZCUL8cPOWtnP');
  assert.equal(real.characters.abu_samir.id, 'ImbiOuCPuOOSk0iSh31F');
  assert.equal(real.characters.umm_samir.id, 'Yo6x25A93cpBAqe9B91H');
  assert.equal(real.characters.judy.id, 'hxVLXZtpLMZepthqBUI4');
  assert.deepEqual(Object.entries(real.characters).filter(([, v]) => v.pending).map(([k]) => k), []);
  for (const [id, v] of Object.entries(real.characters)) assert.match(v.id, /^[A-Za-z0-9]{20}$/, id);
});

test('a line without speaker uses the gender voice: --m / --f first, else the defaults', () => {
  assert.deepEqual(voiceForLine({ gender: 'f' }, map), { id: SALMA, name: 'Salma', pending: false });
  assert.deepEqual(voiceForLine({ gender: 'm' }, map, { m: 'other0000000000000000' }), { id: 'other0000000000000000', name: 'other0000000000000000', pending: false });
});

test('a character line uses its own voice, which --m / --f never override', () => {
  assert.deepEqual(voiceForLine({ gender: 'f', speaker: 'shir' }, map, { f: 'x' }), { id: 'jAAHNNqlbAX9iWjJPEtE', name: 'Sara', pending: false, speaker: 'shir' });
});

test('a pending or unknown speaker falls back to the gender voice and is pending', () => {
  assert.deepEqual(voiceForLine({ gender: 'f', speaker: 'newcomer' }, map), { id: SALMA, name: 'Salma', pending: true, speaker: 'newcomer' });
  assert.equal(voiceForLine({ gender: 'm', speaker: 'nobody' }, map).pending, true);
  const lines = [{ key: 'a', gender: 'f', speaker: 'newcomer' }, { key: 'b', gender: 'f', speaker: 'shir' }, { key: 'c', gender: 'm' }];
  assert.deepEqual(splitPending(lines, map).ready.map((l) => l.key), ['b', 'c']);
  assert.deepEqual(splitPending(lines, map).pending.map((l) => l.key), ['a']);
  assert.deepEqual(splitPending(lines, map, true).ready.map((l) => l.key), ['a', 'b', 'c']);
  assert.equal(voiceName('jAAHNNqlbAX9iWjJPEtE', map), 'Sara');
  assert.equal(voiceName('zzz', map), 'zzz');
});

test('apply.mjs leaves out a pending speaker and a take made in another voice, and records the voice used', () => {
  const root = mkdtempSync(join(tmpdir(), 'apply-voices-'));
  const dirs = Object.fromEntries(['clips', 'applied', 'mp3'].map((d) => [d, join(root, d)]));
  for (const d of Object.values(dirs)) mkdirSync(d);
  const K = (n) => n.toString(16).padStart(16, '0');
  const lines = [
    { key: K(1), gender: 'f', speaker: 'shir', ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' },
    { key: K(2), gender: 'f', speaker: 'newcomer', ar: 'أهلا', heTranslit: 'אַהְלַא' },
    { key: K(3), gender: 'f', speaker: 'shir', ar: 'شو', heTranslit: 'שוּ' },
    { key: K(4), gender: 'm', ar: 'لا', heTranslit: 'לַא' },
  ];
  for (const n of [1, 2, 3, 4]) writeFileSync(join(dirs.clips, `${K(n)}.mp3`), `take ${n}`);
  const sent = (voice) => ({ text: 'x', model: 'eleven_v4', voice });
  writeFileSync(join(dirs.clips, 'sent.json'), JSON.stringify({ [K(1)]: sent('jAAHNNqlbAX9iWjJPEtE'), [K(2)]: sent(SALMA), [K(3)]: sent(SALMA), [K(4)]: sent(HADI) }));
  const r = applyTakes({ unit: 'u27', lines, clipsDir: dirs.clips, appliedDir: dirs.applied, mp3Dir: dirs.mp3, voiceMap: map });
  assert.deepEqual(r.pending, [`${K(2)} (newcomer)`]);
  assert.deepEqual(r.wrongVoice, [`${K(3)} (shir: made with Salma, wants Sara)`]);
  assert.deepEqual(r.rows.map((x) => [x.key, x.speaker, x.voice]), [[K(1), 'shir', 'Sara'], [K(4), undefined, 'Hadi N']]);
  assert.ok(!('speaker' in r.rows[1]));
  assert.ok(existsSync(join(dirs.mp3, `${K(1)}.mp3`)) && !existsSync(join(dirs.mp3, `${K(2)}.mp3`)));
  const all = applyTakes({ unit: 'u27', lines, clipsDir: dirs.clips, appliedDir: dirs.applied, mp3Dir: dirs.mp3, voiceMap: map, allowPending: true, dryRun: true });
  assert.equal(all.rows.length, 4);
});

test('every speaker of a character-voice line in the course has an entry in voices.json', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const real = loadVoiceMap();
  const speakers = new Set();
  for (const unit of course.units.filter((u) => u.characterVoices)) for (const l of buildLines(course, unit.id)) if (l.speaker) speakers.add(l.speaker);
  // A release may ship before its first character-voice unit (u27); then there is nothing to check.
  assert.deepEqual([...speakers].filter((s) => !real.characters[s]), []);
});
