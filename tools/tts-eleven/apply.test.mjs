// apply.mjs: copies accepted takes over the app's mp3 and merges rows into applied/eleven-<unit>.json.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyTakes, parseTakes } from './apply.mjs';

const K = (n) => n.toString(16).padStart(16, '0');
const lines = [
  { key: K(1), gender: 'm', ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' },
  { key: K(2), gender: 'f', ar: 'كيفك؟', heTranslit: 'כִּיפִכּ?' },
  { key: K(3), gender: 'm', ar: 'شو', heTranslit: 'שוּ' },
  { key: K(4), gender: 'm', ar: 'بدّك', heTranslit: 'בִּדַּכּ' },
  { key: K(5), gender: 'm', ar: 'yalla 3arabi', heTranslit: 'יַאלְלַה' }, // not speech
  { key: K(6), gender: 'm', ar: 'كمان', heTranslit: 'כַּמַאן' }, // no take made
];

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'apply-'));
  const dirs = Object.fromEntries(['clips', 'takes', 'applied', 'mp3'].map((d) => [d, join(root, d)]));
  for (const d of Object.values(dirs)) mkdirSync(d);
  for (const n of [1, 2, 3, 4, 5]) writeFileSync(join(dirs.clips, `${K(n)}.mp3`), `first ${n}`);
  writeFileSync(join(dirs.clips, 'sent.json'), JSON.stringify({ [K(1)]: { text: 'مرحبى', model: 'eleven_v4', voice: 'IYnFszSKzmym2OstwHS0' }, [K(2)]: { text: 'كيفك؟', model: 'eleven_v4', voice: 'a1KZUXKFVFDOb33I1uqr' } }));
  writeFileSync(join(dirs.takes, `${K(2)}.t2.mp3`), 'retake 2');
  writeFileSync(join(dirs.takes, 'takes-1.json'), JSON.stringify([{ key: K(2), take: 2, file: `${K(2)}.t2.mp3`, text: 'كيفِك؟', model: 'eleven_v4', voice: 'a1KZUXKFVFDOb33I1uqr' }]));
  writeFileSync(join(dirs.applied, 'eleven-u24.json'), JSON.stringify([{ key: K(4), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't0', ar: 'بدّك', sent: 'بدّك' }]));
  // An earlier run of u25 already applied K(3) with take t1, and an unrelated key.
  writeFileSync(join(dirs.applied, 'eleven-u25.json'), JSON.stringify([{ key: K(9), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't0', ar: 'لا', sent: 'لا' }, { key: K(3), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't1', ar: 'شو', sent: 'شو' }], null, 1) + '\n');
  return dirs;
}

const run = (dirs, extra = {}) =>
  applyTakes({ unit: 'u25', lines, clipsDir: dirs.clips, takesDir: dirs.takes, appliedDir: dirs.applied, mp3Dir: dirs.mp3, ...extra });

test('parseTakes reads key=t<n> lists', () => {
  assert.deepEqual([...parseTakes(`${K(2)}=t2,${K(3)}=1`)], [[K(2), 2], [K(3), 1]]);
  assert.deepEqual([...parseTakes(undefined)], []);
  assert.throws(() => parseTakes(`${K(2)}=t0`), /n >= 1/);
  assert.throws(() => parseTakes('abc=t2'), /key=t<n>/);
});

test('applies first takes and chosen retakes, merges in place, skips what it must', () => {
  const dirs = fixture();
  const r = run(dirs, { takes: new Map([[K(2), 2]]) });
  assert.deepEqual(r.noClip, [K(6)]);
  assert.deepEqual(r.elsewhere, [`${K(4)} (eleven-u24.json)`]);
  assert.deepEqual(r.recomputed, [K(3)]);
  const list = JSON.parse(readFileSync(join(dirs.applied, 'eleven-u25.json'), 'utf8'));
  assert.deepEqual(list, [
    { key: K(9), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't0', ar: 'لا', sent: 'لا' },
    { key: K(3), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't0', ar: 'شو', sent: 'شو' },
    { key: K(1), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't0', ar: 'مرحبا', sent: 'مرحبى' },
    { key: K(2), gender: 'f', voice: 'Salma', model: 'eleven_v4', take: 't2', ar: 'كيفك؟', sent: 'كيفِك؟' },
  ]);
  assert.equal(readFileSync(join(dirs.mp3, `${K(1)}.mp3`), 'utf8'), 'first 1');
  assert.equal(readFileSync(join(dirs.mp3, `${K(2)}.mp3`), 'utf8'), 'retake 2');
  assert.throws(() => readFileSync(join(dirs.mp3, `${K(4)}.mp3`)), /ENOENT/); // kept the u24 clip
  assert.throws(() => readFileSync(join(dirs.mp3, `${K(5)}.mp3`)), /ENOENT/); // not speech
});

test('is idempotent, in the existing file format', () => {
  const dirs = fixture();
  run(dirs, { takes: new Map([[K(2), 2]]) });
  const once = readFileSync(join(dirs.applied, 'eleven-u25.json'), 'utf8');
  run(dirs, { takes: new Map([[K(2), 2]]) });
  const twice = readFileSync(join(dirs.applied, 'eleven-u25.json'), 'utf8');
  assert.equal(twice, once);
  assert.equal(once, JSON.stringify(JSON.parse(once), null, 1) + '\n');
});

test('--exclude leaves rejected lines out, --dry-run writes nothing', () => {
  const dirs = fixture();
  const before = readFileSync(join(dirs.applied, 'eleven-u25.json'), 'utf8');
  const r = run(dirs, { exclude: new Set([K(1), K(2)]), dryRun: true });
  assert.deepEqual(r.excluded, [K(1), K(2)]);
  assert.deepEqual(r.rows.map((x) => x.key), [K(3)]);
  assert.equal(readFileSync(join(dirs.applied, 'eleven-u25.json'), 'utf8'), before);
  assert.throws(() => readFileSync(join(dirs.mp3, `${K(3)}.mp3`)), /ENOENT/);
});

test('refuses unknown keys and retakes with no logged text', () => {
  const dirs = fixture();
  assert.throws(() => run(dirs, { exclude: new Set([K(77)]) }), /not a line/);
  assert.throws(() => run(dirs, { takes: new Map([[K(1), 3]]) }), /no take/);
  writeFileSync(join(dirs.takes, `${K(1)}.t3.mp3`), 'retake 3');
  assert.throws(() => run(dirs, { takes: new Map([[K(1), 3]]) }), /text sent is unknown/);
});

test('--take replaces a key applied in another unit', () => {
  const dirs = fixture();
  writeFileSync(join(dirs.takes, `${K(4)}.t1.mp3`), 'retake 1');
  writeFileSync(join(dirs.takes, 'takes-2.json'), JSON.stringify([{ key: K(4), take: 1, file: `${K(4)}.t1.mp3`, text: 'بِدَّك' }]));
  const r = run(dirs, { takes: new Map([[K(4), 1]]) });
  assert.deepEqual(r.elsewhere, []);
  assert.deepEqual(r.rows.find((x) => x.key === K(4)), { key: K(4), gender: 'm', voice: 'Hadi N', model: 'eleven_v4', take: 't1', ar: 'بدّك', sent: 'بِدَّك' });
});

test('--sample: a row records how it passed, and an unheard clip waits for the sample result (ADR 0031 §2)', () => {
  const dirs = fixture();
  const d = { always: { [K(1)]: ['intro'] }, candidates: [K(2), K(3)], sampled: [K(2)], unheard: [K(3)] };
  const waiting = run(dirs, { draws: [d] });
  assert.deepEqual(waiting.rows.map((r) => [r.key, r.passed]), [[K(1), 'heard'], [K(2), 'sampled']]);
  assert.match(waiting.notSampled[0], new RegExp(`^${K(3)} .*no result`));
  const done = run(dirs, { draws: [{ ...d, result: { bad: [] } }] });
  assert.deepEqual(done.rows.map((r) => [r.key, r.passed]), [[K(1), 'heard'], [K(2), 'sampled'], [K(3), 'unheard']]);
  assert.equal(run(dirs).rows[0].passed, undefined);
});
