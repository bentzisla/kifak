// ADR 0031 §2 and §5 (sample.mjs): which new clips Ben hears, the seeded half he samples, and the gate on the applied
// lists: an unheard clip needs a draw the seed reproduces, a Gemini pass, a sample that passed, and take 1.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { WRONG_FILE, appliedRows, checkRecords, classify, draw, heardWords, loadDraws, passedOf, planDraw, samplesDir, unheardStats, verdict, wordsOf } from './sample.mjs';

const K = (n) => n.toString(16).padStart(16, '0');
const voiceMap = { defaults: { m: { id: 'M', name: 'Hadi N' }, f: { id: 'F', name: 'Salma' } }, characters: { samira: { id: 'S', name: 'Samira V' } } };
const line = (n, ar, extra = {}) => ({ key: K(n), gender: 'm', ar, heTranslit: 'x', ...extra });

test('wordsOf drops vowel marks and punctuation', () => {
  assert.deepEqual(wordsOf('بدّي أَحكي، عربيّ؟'), ['بدي', 'أحكي', 'عربي']);
});

test('draw: the same seed gives the same half, rounded up, and the two halves cover the candidates', () => {
  const keys = Array.from({ length: 11 }, (_, i) => K(i));
  const a = draw(keys, 42);
  assert.deepEqual(a, draw([...keys].reverse(), 42));
  assert.equal(a.sampled.length, 6);
  assert.deepEqual([...a.sampled, ...a.unheard].sort(), keys);
  assert.notDeepEqual(a, draw(keys, 43));
  assert.deepEqual(draw([], 1), { sampled: [], unheard: [] });
});

test('classify: intro, checkpoint, respell, Gemini and reported lines are always heard', () => {
  const lines = [line(1, 'بيت'), line(2, 'في بيت'), line(3, 'هم في بيت', { heTranslit: 'הֻמֶּה פִי בֵּית' }), line(4, 'بيت بيت'), line(5, 'بيت في'), line(6, 'في في')];
  const r = classify({
    lines,
    sources: new Map([[K(1), ['lexicon:w.bet', 'u34.l1#0:intro_card']], [K(2), ['u34:checkpoint']]]),
    respell: [{ ar: 'هم', heTranslit: 'הֻמֶּה', send: 'هُمِّهْ' }],
    flagged: new Set([K(4)]),
    reported: new Set([K(5)]),
    voiceMap,
  });
  assert.deepEqual(r.always, { [K(1)]: ['intro'], [K(2)]: ['checkpoint'], [K(3)]: ['respell'], [K(4)]: ['gemini'], [K(5)]: ['reported'] });
  assert.deepEqual(r.candidates, [K(6)]);
});

test('classify: the first line with a word that voice has no heard clip of is heard, and covers the word', () => {
  const heard = heardWords([
    { voice: 'Hadi N', ar: 'بدّي قهوة' },
    { voice: 'Hadi N', ar: 'شاي', passed: 'unheard' }, // nobody heard it
    { voice: 'Salma', ar: 'حليب' },
  ]);
  const lines = [
    line(1, 'بدي قهوة'), // every word heard in Hadi N
    line(2, 'بدي شاي'), // شاي only in an unheard clip
    line(3, 'شاي بدي'), // covered by line 2
    line(4, 'بدي حليب'), // حليب only heard in Salma
    line(5, 'بدي قهوة', { gender: 'f' }), // Salma never said these
    line(6, 'قهوة', { speaker: 'samira' }), // a character voice of its own
  ];
  const r = classify({ lines, heard, voiceMap });
  assert.deepEqual(r.always, { [K(2)]: ['new-word'], [K(4)]: ['new-word'], [K(5)]: ['new-word'], [K(6)]: ['new-word'] });
  assert.deepEqual(r.candidates, [K(1), K(3)]);
});

const drawOf = (extra = {}) => {
  const candidates = Array.from({ length: 40 }, (_, i) => K(100 + i));
  return { unit: 'u34', list: 'eleven-u34.json', seed: 7, gemini: { models: ['a', 'b'], flagged: 0 }, always: { [K(1)]: ['intro'] }, candidates, ...draw(candidates, 7), ...extra };
};

test('verdict: more than 1 bad in 20 fails the sample', () => {
  const d = drawOf();
  assert.deepEqual(verdict(d), { open: true, failed: false, bad: 0, size: 20 });
  assert.equal(verdict({ ...d, result: { bad: [d.sampled[0]] } }).failed, false);
  assert.equal(verdict({ ...d, result: { bad: d.sampled.slice(0, 2) } }).failed, true);
  assert.equal(verdict({ ...d, sampled: [], unheard: [] }).open, false);
});

test('passedOf: heard, sampled, unheard; an unheard key waits for the result and is heard after a failed sample or a retake', () => {
  const d = drawOf();
  const u = d.unheard[0];
  assert.deepEqual(passedOf([d], K(1)), { passed: 'heard' });
  assert.deepEqual(passedOf([d], d.sampled[0]), { passed: 'sampled' });
  assert.match(passedOf([d], u).blocked, /no result/);
  assert.deepEqual(passedOf([{ ...d, result: { bad: [] } }], u), { passed: 'unheard' });
  assert.deepEqual(passedOf([{ ...d, result: { bad: d.sampled.slice(0, 2) } }], u), { passed: 'heard' });
  assert.deepEqual(passedOf([d], u, 2), { passed: 'heard' });
  assert.deepEqual(passedOf([d], K(999)), {});
});

test('planDraw records the unit, seed, Gemini pass and both halves', () => {
  const lines = Array.from({ length: 5 }, (_, i) => line(i, 'بيت'));
  const d = planDraw({ unit: 'u34', seed: 3, gemini: { models: ['a'], flagged: 0 }, lines, heard: heardWords([{ voice: 'Hadi N', ar: 'بيت' }]), voiceMap });
  assert.equal(d.list, 'eleven-u34.json');
  assert.deepEqual({ sampled: d.sampled, unheard: d.unheard }, draw(d.candidates, 3));
  assert.equal(d.sampled.length, 3);
});

test('checkRecords: the gate on sampled and unheard rows', () => {
  const d = drawOf({ result: { bad: [] } });
  const row = (key, passed, take = 't0') => ({ file: 'eleven-u34.json', key, passed, take });
  const rows = [row(K(1), 'heard'), row(K(2), undefined), row(d.sampled[0], 'sampled', 't2'), row(d.unheard[0], 'unheard')];
  assert.deepEqual(checkRecords(rows, () => [d]), []);
  assert.match(checkRecords(rows, () => [])[0], /no draw/);
  // A split made by hand: the seed does not give it.
  const byHand = { ...d, sampled: d.unheard, unheard: d.sampled };
  assert.match(checkRecords([row(d.sampled[0], 'unheard')], () => [byHand])[0], /seed 7 does not give this split/);
  assert.match(checkRecords([row(d.unheard[0], 'unheard')], () => [{ ...d, gemini: undefined }])[0], /no Gemini pass/);
  assert.match(checkRecords([row(d.unheard[0], 'unheard')], () => [{ ...d, result: undefined }])[0], /no result/);
  assert.match(checkRecords([row(d.unheard[0], 'unheard')], () => [{ ...d, result: { bad: d.sampled.slice(0, 2) } }])[0], /sample failed/);
  assert.match(checkRecords([row(d.unheard[0], 'unheard', 't1')], () => [d])[0], /take 1/);
  assert.match(checkRecords([row(K(5), 'maybe')], () => [d])[0], /unknown passed/);
});

test('unheardStats: the share confirmed wrong, and the stop past 3% from 100 clips', () => {
  const rows = Array.from({ length: 120 }, (_, i) => ({ key: K(i), passed: 'unheard' }));
  assert.deepEqual({ ...unheardStats(rows, []), unheard: undefined }, { unheard: undefined, shipped: 120, wrong: 0, share: 0, stop: false });
  // Three wrong ones, already retaken (so no longer unheard), and one still unheard: 4 of 123.
  const wrong = [{ key: K(500) }, { key: K(501) }, { key: K(502) }, { key: K(0) }];
  const s = unheardStats(rows, wrong);
  assert.equal(s.shipped, 123);
  assert.equal(s.stop, true);
  assert.equal(unheardStats(rows, wrong.slice(0, 3)).stop, false);
  assert.equal(unheardStats(rows.slice(0, 50), wrong).stop, false); // under 100 clips nothing is measured
});

test('gate: every sampled or unheard clip of the course has a valid draw (ADR 0031 §2)', () => {
  assert.deepEqual(checkRecords(appliedRows(), (file) => loadDraws(file)), []);
});

test('gate: unheard clips stay under 3% confirmed wrong, or none is left unheard (ADR 0031 §5)', () => {
  const wrongPath = join(samplesDir, WRONG_FILE);
  const s = unheardStats(appliedRows(), existsSync(wrongPath) ? JSON.parse(readFileSync(wrongPath, 'utf8')) : []);
  assert.ok(!s.stop || s.unheard.length === 0, `${s.wrong} of ${s.shipped} unheard clips were confirmed wrong: sampling stops, Ben hears the ${s.unheard.length} still unheard (node tools/tts-eleven/sample.mjs unheard --keys)`);
});

test('audio: none (ADR 0031 §4): an answer marked so is no clip of the manifest', async () => {
  const { buildManifest } = await import('../tts-azure/walk.mjs');
  const text = (ar, extra = {}) => ({ ar, heTranslit: 'בֵּית', ...extra });
  const course = {
    characters: [],
    lexicon: {},
    units: [{ id: 'u01', lessonsData: { l1: { id: 'u01.l1', exercises: [
      { kind: 'tile_build', promptHe: 'x', answer: text('في بيت', { audio: 'none' }), distractors: [] },
      { kind: 'say_he_to_ar', promptHe: 'x', target: text('بيت') },
    ] } } }],
  };
  const rows = buildManifest(course);
  assert.deepEqual(rows.map((r) => r.sources), [['u01.l1#1:say_he_to_ar']]);
});
