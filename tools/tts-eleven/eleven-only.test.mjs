// ADR 0015 (amended 2026-10-20): from u25 on every clip is ElevenLabs, and an applied ElevenLabs clip is never
// revoiced or pruned by tools/tts-azure/generate.mjs. The last test is the merge gate on the real course.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { coursePath, manifestPath, mp3Dir } from '../tts-azure/paths.mjs';
import { buildManifest } from '../tts-azure/walk.mjs';
import { ELEVEN_ONLY_FROM_UNIT, audioGaps, elevenOnlyGaps, isElevenOnly, loadApplied, loadAzureLegacy, planGenerate, pruneList, unitOfSource } from '../tts-azure/eleven-only.mjs';

const lexicon = {
  'w.old': { id: 'w.old', introducedIn: 'u10.l2' },
  'w.new': { id: 'w.new', introducedIn: 'u25.l1' },
};
const row = (key, ...sources) => ({ key, voice: 'ar-JO-TaimNeural', ttsText: 'x y', heTranslit: 'x y', sources });
const old = row('000000000000000a', 'lexicon:w.old', 'u10.l2#3:intro_card');
const newItem = row('000000000000000b', 'lexicon:w.new');
const shared = row('000000000000000c', 'u12.l1#1:speak', 'u26.l3#4:speak'); // an earlier clip reused in Section 4
const checkpoint = row('000000000000000d', 'u25:checkpoint');
const tip = row('000000000000000e', 'u24:grammarTip');
const later = row('000000000000000f', 'u101.l1#0:story');
const moved = row('0000000000000010', 'u17.l2#5:dialogue'); // a unit moved to ElevenLabs, still on Azure
const manifest = [old, newItem, shared, checkpoint, tip, later, moved];

test('the threshold is u25 (Section 4)', () => assert.equal(ELEVEN_ONLY_FROM_UNIT, 25));

test('unitOfSource: lexicon items by introducedIn, everything else by the unit id it names', () => {
  assert.equal(unitOfSource('lexicon:w.new', lexicon), 'u25');
  assert.equal(unitOfSource('lexicon:w.gone', lexicon), undefined);
  assert.equal(unitOfSource('u25.l2#10:tile_build', lexicon), 'u25');
  assert.equal(unitOfSource('u31:grammarTip', lexicon), 'u31');
});

test('isElevenOnly: any source in u25 or later, a shared key included', () => {
  assert.deepEqual(
    manifest.map((r) => isElevenOnly(r, lexicon)),
    [false, true, true, true, false, true, false],
  );
});

test('planGenerate never gives Azure an ElevenLabs-only row, missing or revoiced', () => {
  const plan = planGenerate({ manifest, have: new Set(), applied: new Map(), lexicon, revoice: () => true, allowAzure: true });
  assert.deepEqual(plan.synthesize.map((r) => r.key), [old.key, tip.key, moved.key]);
  assert.deepEqual(plan.waiting.map((r) => r.key), [newItem.key, shared.key, checkpoint.key, later.key]);
});

test('planGenerate: --revoice-* skips applied keys, a missing applied key is reported, not refilled', () => {
  const have = new Set(manifest.map((r) => r.key).filter((k) => k !== moved.key));
  const applied = new Map([
    [old.key, 'eleven-u10.json'],
    [shared.key, 'eleven-u26.json'],
    [moved.key, 'eleven-u17.json'],
  ]);
  const plan = planGenerate({ manifest, have, applied, lexicon, revoice: () => true, legacy: new Set([tip.key]) });
  assert.deepEqual(plan.synthesize.map((r) => r.key), [tip.key]);
  assert.deepEqual(plan.revoiceSkipped.map((r) => r.key), [old.key, newItem.key, shared.key, checkpoint.key, later.key]);
  assert.deepEqual(plan.appliedMissing.map((r) => r.key), [moved.key]);
  assert.deepEqual(plan.waiting.map((r) => r.key), [newItem.key, checkpoint.key, later.key]);
});

test('planGenerate reports the keys of ElevenLabs units that are in no applied list', () => {
  const applied = new Map([
    [old.key, 'eleven-u17.json'], // makes u17 an ElevenLabs unit
    ['ffffffffffffffff', 'eleven-u10l2.json'], // a lesson list does not make u10 one
  ]);
  const plan = planGenerate({ manifest, have: new Set(manifest.map((r) => r.key)), applied, lexicon });
  assert.deepEqual(plan.synthesize, []);
  assert.deepEqual(Object.fromEntries(plan.unapplied), {
    u101: [later.key],
    u17: [moved.key],
    u25: [newItem.key, checkpoint.key],
    u26: [shared.key],
  });
});

test('planGenerate --limit caps only what Azure makes', () => {
  const plan = planGenerate({ manifest, have: new Set(), applied: new Map(), lexicon, limit: 1, allowAzure: true });
  assert.deepEqual(plan.synthesize.map((r) => r.key), [old.key]);
  assert.equal(plan.waiting.length, 4);
});

test('planGenerate without --allow-azure remakes only legacy Azure keys; a new key waits for ElevenLabs (§5b)', () => {
  const have = new Set([tip.key]);
  const legacy = new Set([old.key, tip.key]);
  const missing = planGenerate({ manifest, have, applied: new Map(), lexicon, legacy });
  assert.deepEqual(missing.synthesize.map((r) => r.key), [old.key]); // a deleted legacy clip may be restored
  assert.deepEqual(missing.waiting.map((r) => r.key), [newItem.key, shared.key, checkpoint.key, later.key, moved.key]);
  const revoiced = planGenerate({ manifest, have: new Set([tip.key, moved.key]), applied: new Map(), lexicon, legacy, revoice: () => true });
  assert.deepEqual(revoiced.synthesize.map((r) => r.key), [old.key, tip.key]);
});

test('audioGaps: a silent row, a new Azure clip and a stale legacy key', () => {
  const rows = [old, tip, moved];
  const gaps = audioGaps({
    manifest: rows,
    have: new Set([old.key, tip.key]),
    applied: new Map([['ffffffffffffffff', 'eleven-u10.json']]),
    legacy: new Set([old.key, 'ffffffffffffffff', 'eeeeeeeeeeeeeeee']),
  });
  assert.deepEqual(gaps, { silent: [moved.key], newAzure: [tip.key], staleLegacy: ['ffffffffffffffff', 'eeeeeeeeeeeeeeee'] });
});

test('pruneList deletes keys that left the manifest, never an applied key', () => {
  const names = [`${old.key}.mp3`, 'aaaaaaaaaaaaaaaa.mp3', 'bbbbbbbbbbbbbbbb.mp3', 'notes.txt'];
  assert.deepEqual(pruneList({ names, manifest, applied: new Map([['bbbbbbbbbbbbbbbb', 'eleven-u17.json']]) }), ['aaaaaaaaaaaaaaaa.mp3']);
});

test('elevenOnlyGaps flags a Section 4 row that is silent or not ElevenLabs', () => {
  const rows = [old, newItem];
  assert.deepEqual(elevenOnlyGaps({ manifest: rows, have: new Set([old.key]), applied: new Map(), lexicon }), {
    silent: [newItem.key],
    notApplied: [newItem.key],
  });
  // An mp3 that is in no applied list is an Azure (or unrecorded) clip: still a gap.
  assert.deepEqual(elevenOnlyGaps({ manifest: rows, have: new Set([newItem.key]), applied: new Map(), lexicon }), {
    silent: [],
    notApplied: [newItem.key],
  });
  assert.deepEqual(elevenOnlyGaps({ manifest: rows, have: new Set([newItem.key]), applied: new Map([[newItem.key, 'eleven-u25.json']]), lexicon }), {
    silent: [],
    notApplied: [],
  });
});

test('gate: every clip of u25 or later is an applied ElevenLabs mp3', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const gaps = elevenOnlyGaps({ manifest: buildManifest(course), have, applied: loadApplied(), lexicon: course.lexicon });
  const how = 'run the Section 4 flow in tools/tts-eleven/README.md (lines.mjs, pilot.mjs, page.mjs, apply.mjs)';
  assert.deepEqual(gaps.silent, [], `ElevenLabs-only clips with no mp3 (silent in the app): ${how}`);
  assert.deepEqual(gaps.notApplied, [], `ElevenLabs-only clips in no applied list (Azure or unrecorded audio): ${how}`);
});

test('gate: every clip is ElevenLabs or a legacy Azure clip, none is silent, the manifest is current (ADR 0015 §5b)', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const manifest = buildManifest(course);
  assert.deepEqual(JSON.parse(readFileSync(manifestPath, 'utf8')), manifest, 'tools/tts-azure/manifest.json is stale: run pnpm tts:manifest and commit it');
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const gaps = audioGaps({ manifest, have, applied: loadApplied(), legacy: loadAzureLegacy() });
  const how = 'record an ElevenLabs take (tools/tts-eleven/README.md: lines.mjs, pilot.mjs, page.mjs, apply.mjs)';
  assert.deepEqual(gaps.silent, [], `clips with no mp3 (silent in the app; there is no device voice): ${how}`);
  assert.deepEqual(gaps.newAzure, [], `mp3s in no applied list and not in tools/tts-azure/azure-legacy.json (a new Azure clip): ${how}`);
  assert.deepEqual(gaps.staleLegacy, [], 'azure-legacy.json lists keys that are ElevenLabs now or gone: run node tools/tts-azure/legacy.mjs');
});

test('azure-legacy.json only shrinks', () => {
  // 1521 Azure clips on 2026-10-25. Lower this when legacy.mjs drops keys; never raise it (ADR 0015 §5b).
  assert.ok(loadAzureLegacy().size <= 1521);
});
