#!/usr/bin/env node
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse, stringify } from 'yaml';

const here = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.join(here, 'index.mjs');
const validDir = path.join(here, 'fixtures', 'valid', 'content');
const invalidDir = path.join(here, 'fixtures', 'invalid', 'content');

function run(dir, extra = []) {
  const r = spawnSync('node', [indexPath, dir, '--json', ...extra], { encoding: 'utf-8' });
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* leave null */ }
  return { code: r.status, json, stdout: r.stdout, stderr: r.stderr };
}

/** Copy the valid fixture to a temp dir, apply `mutate(read, write)`, run the validator. */
function mutated(mutate) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
  fs.cpSync(validDir, tmp, { recursive: true });
  const edit = (rel, fn) => {
    const p = path.join(tmp, rel);
    const data = parse(fs.readFileSync(p, 'utf-8'));
    const out = fn(data);
    fs.writeFileSync(p, stringify(out === undefined ? data : out));
  };
  mutate(edit, tmp);
  try { return run(tmp); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok   ${name}`); }
  else { failed++; console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`); }
}
const hasErr = (r, re) => r.json && r.json.errors.some((e) => re.test(e.message));
const L1 = 'units/u01-test/l1.yaml';
const L2 = 'units/u01-test/l2.yaml';

console.log('valid fixture');
const v = run(validDir);
check('valid fixture exits 0 with zero errors', v.code === 0 && v.json && v.json.errors.length === 0, v.stdout);
check('--json output is machine-readable', v.json && v.json.ok === true && Array.isArray(v.json.warnings));
check('human output works without --json', spawnSync('node', [indexPath, validDir], { encoding: 'utf-8' }).status === 0);

console.log('invalid fixture');
const inv = run(invalidDir);
check('invalid fixture exits 1', inv.code === 1);
check('reports newItems > 7', hasErr(inv, /newItems \(max 7\)/));
check('reports MSA hit in lexicon', inv.json && inv.json.errors.some((e) => e.file.startsWith('lexicon') && /MSA/.test(e.message)));
check('reports MSA hit in lesson ar', inv.json && inv.json.errors.some((e) => e.file.includes('l1.yaml') && /MSA/.test(e.message)));

console.log('item 2: lexicon glob/merge');
check('frame defined only in items.frames.yaml resolves (valid passes)', v.code === 0);
const dupe = mutated((edit) => edit('lexicon/items.frames.yaml', (d) => { d.items[0].id = 'w.marhaba'; }));
check('duplicate ids across lexicon files are errors', hasErr(dupe, /Duplicate item id/));
const unknownFrame = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.frames = ['f.nope']; }));
check('unknown frame is an error', hasErr(unknownFrame, /unknown frame: f\.nope/));
const noFrames = mutated((edit, tmp) => fs.unlinkSync(path.join(tmp, 'lexicon/items.frames.yaml')));
check('removing items.frames.yaml makes frame unknown', hasErr(noFrames, /unknown frame/));

console.log('item 3: MSA lint everywhere');
const msaOption = mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'translate_select');
  ex.options[1].ar = 'ماذا';
}));
check('MSA word hidden in a lesson option is caught', msaOption.code === 1 && hasErr(msaOption, /MSA blocklist hit: "ماذا"/) &&
  msaOption.json.errors.some((e) => /options\[1\]\.ar/.test(e.path)));
const msaVocalized = mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'read_select');
  ex.prompt.arVocalized = 'مَاذَا';
}));
check('MSA in arVocalized (diacritics stripped) is caught', hasErr(msaVocalized, /"ماذا"/));
const hebInAr = mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'translate_select');
  ex.options[1].ar = 'شבעان';
}));
check('Hebrew letters inside an ar field are caught', hasErr(hebInAr, /Hebrew letters inside Arabic text/));
const hebInMarkup = mutated((edit) => edit(L1, (d) => {
  d.exercises.push({ kind: 'tip_card', titleHe: 'טיפ', bodyHe: 'אומרים {ar:شבעان}' });
}));
check('Hebrew letters inside {ar:…} markup are caught', hasErr(hebInMarkup, /Hebrew letters inside Arabic markup/));
const msaByGender = mutated((edit) => edit('lexicon/items.yaml', (d) => {
  d.items[0].text.byGender = { m: { ar: 'مرحبا ماذا', heTranslit: 'x' } };
}));
check('MSA in byGender is caught', hasErr(msaByGender, /"ماذا"/));
const msaDialogue = mutated((edit) => edit(L2, (d) => {
  const dlg = d.exercises.find((e) => e.kind === 'dialogue');
  dlg.lines[0].text.ar = 'ليس هنا';
}));
check('MSA in dialogue line (pattern rule) is caught', hasErr(msaDialogue, /pattern hit: laysa/));
const msaPhrase = mutated((edit) => edit(L2, (d) => {
  d.exercises.find((e) => e.kind === 'speak_respond').questionAudio.ar = 'كيف حالك';
}));
check('multi-word MSA phrase is caught', hasErr(msaPhrase, /"كيف حالك"/));
const msaTip = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.grammarTip.examples[0].ar = 'ماذا'; }));
check('MSA in unit grammarTip example is caught', hasErr(msaTip, /"ماذا"/));
const msaAnswer = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'type_ar').answers = ['ماذا'];
}));
check('MSA in type_ar answers is caught', hasErr(msaAnswer, /"ماذا"/));
// the valid fixture contains ماذا inside msaContrast and must not be flagged (covered by valid passing)
check('msaContrast is exempt (valid fixture passes)', v.code === 0);

console.log('item 4: counts, ratio, kinds, answers');
const noTip = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { delete d.grammarTip; }));
check('grammar_tip without unit.grammarTip is an error', hasErr(noTip, /grammar_tip exercise but/));
const tooFew = mutated((edit) => edit(L1, (d) => { d.exercises.splice(8, 2); }));
check('exercise count <12 (excluding grammar_tip) is an error', hasErr(tooFew, /must be 12-16/));
const tipNotCounted = mutated((edit) => edit(L1, (d) => {
  // l1 has 12 counted exercises + 1 grammar_tip; add 4 more counted => 16 counted (ok), 17 raw
  for (let i = 0; i < 4; i++) d.exercises.push({ kind: 'speak', target: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } });
}));
check('grammar_tip is excluded from the 12-16 count (16 counted + tip passes)', tipNotCounted.code === 0, JSON.stringify(tipNotCounted.json && tipNotCounted.json.errors));
const tooMany = mutated((edit) => edit(L1, (d) => {
  for (let i = 0; i < 5; i++) d.exercises.push({ kind: 'speak', target: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } });
}));
check('17 counted exercises is an error', hasErr(tooMany, /\(must be 12-16\)/));
const lowRatio = mutated((edit) => edit(L2, (d) => {
  d.exercises = d.exercises.map((e) => (['tile_build', 'type_ar', 'listen_type', 'speak', 'tile_build_he', 'type_translit'].includes(e.kind)
    ? { kind: 'read_select', prompt: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }, options: ['a', 'b'], answer: 0 } : e));
}));
check('production ratio < 50% from L2 is an error', hasErr(lowRatio, /Production exercises/));
// ratio denominator excludes intro_card: 1 intro + (2 production out of 4 non-intro) must pass; with intro counted it would be 2/5
const ratioDenom = mutated((edit) => edit(L2, (d) => {
  const intro = d.exercises[0];
  const prod = [];
  const other = { kind: 'read_select', prompt: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }, options: ['a', 'b'], answer: 0 };
  d.exercises = [intro, intro, intro, intro, ...Array(6).fill(other), ...Array(6).fill({ kind: 'speak', target: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } }), prod].flat();
  d.newItems = ['w.salam'];
}));
check('ratio denominator excludes intro_card (6/12 passes despite 4 intros)', !hasErr(ratioDenom, /Production exercises/), JSON.stringify(ratioDenom.json && ratioDenom.json.errors));
const l1NoRatio = mutated((edit) => edit(L1, (d) => {
  d.exercises = d.exercises.map((e) => (e.kind === 'speak' ? { ...e, kind: 'read_select', prompt: e.target, options: ['a', 'b'], answer: 0 } : e));
}));
check('L1 is exempt from production ratio', !hasErr(l1NoRatio, /Production exercises/));
console.log('ADR 0013: lesson length per type and story lessons');
const T = { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' };
const sel = () => ({ kind: 'read_select', prompt: T, options: ['a', 'b'], answer: 0 });
const spk = () => ({ kind: 'speak', target: T });
const storyDialogue = (d) => d.exercises.find((e) => e.kind === 'dialogue');
/** Rewrite l2 as a lesson of the given type with the given exercises (the dialogue is copied from l2). */
const asType = (type, build, extra = {}) => mutated((edit) => edit(L2, (d) => {
  const dlg = storyDialogue(d);
  d.type = type; d.newItems = []; d.reviewItems = ['w.marhaba'];
  d.exercises = build(dlg);
  Object.assign(d, extra);
}));
const rl = (n) => asType('real_life', () => Array.from({ length: n }, (_, i) => (i % 2 ? sel() : spk())));
check('real_life with 8 counted exercises passes the length rule', !hasErr(rl(8), /must be/), JSON.stringify(rl(8).json.errors));
check('real_life with 7 counted exercises is an error (8-16)', hasErr(rl(7), /(must be 8-16)/));
check('real_life with 17 counted exercises is an error (8-16)', hasErr(rl(17), /(must be 8-16)/));
const rl9 = asType('real_life', () => Array.from({ length: 9 }, () => sel()));
check('real_life keeps the production ratio', hasErr(rl9, /Production exercises/));
const frame8 = mutated((edit) => edit(L2, (d) => { d.exercises = d.exercises.slice(0, 9); }));
check('frame with 8 counted exercises still needs 12-16', hasErr(frame8, /(must be 12-16)/));
const story = (n, build) => asType('story', (dlg) => [dlg, ...Array.from({ length: n - 1 }, (_, i) => (build ? build(i) : (i < 2 ? spk() : sel())))]);
check('story with 6 counted exercises passes', story(6).code === 0, JSON.stringify(story(6).json.errors));
check('story with 10 counted exercises passes', story(10).code === 0, JSON.stringify(story(10).json.errors));
check('story with 5 counted exercises is an error (6-10)', hasErr(story(5), /(must be 6-10)/));
check('story with 11 counted exercises is an error (6-10)', hasErr(story(11), /(must be 6-10)/));
check('story is exempt from the 50% production ratio (3/8)', story(8).code === 0 && !hasErr(story(8), /Production exercises/));
const storyTip = asType('story', (dlg) => [{ kind: 'tip_card', titleHe: 't', bodyHe: 'b' }, dlg, spk(), spk(), sel(), sel(), sel(), sel()]);
check('story: a tip_card may precede the dialogue and is not counted', !hasErr(storyTip, /first counted|must be 6-10/), JSON.stringify(storyTip.json.errors));
const storyNew = asType('story', (dlg) => [dlg, spk(), spk(), sel(), sel(), sel()], { newItems: ['w.salam'] });
check('story with newItems is an error', hasErr(storyNew, /story lesson must have empty newItems/));
const storyIntro = asType('story', (dlg) => [dlg, { kind: 'intro_card', item: 'w.salam' }, spk(), spk(), sel(), sel(), sel()]);
check('story with an intro_card is an error', hasErr(storyIntro, /must not contain intro_card/));
const storyTwo = asType('story', (dlg) => [dlg, dlg, spk(), spk(), sel(), sel()]);
check('story with two dialogues is an error', hasErr(storyTwo, /exactly one dialogue \(has 2\)/));
const storyNone = asType('story', () => [spk(), spk(), sel(), sel(), sel(), sel()]);
check('story with no dialogue is an error', hasErr(storyNone, /exactly one dialogue \(has 0\)/));
const storyLate = asType('story', (dlg) => [spk(), dlg, spk(), sel(), sel(), sel()]);
check('story whose dialogue is not first is an error', hasErr(storyLate, /dialogue must be the first counted exercise/));
const storyOneProd = asType('story', (dlg) => [dlg, spk(), sel(), sel(), sel(), sel()]);
check('story with 1 production exercise besides the dialogue is an error', hasErr(storyOneProd, /at least 2 production exercises besides the dialogue \(has 1\)/));
const storyDlgOnly = asType('story', (dlg) => [dlg, sel(), sel(), sel(), sel(), sel()]);
check('the dialogue itself does not count toward the 2 production exercises', hasErr(storyDlgOnly, /\(has 0\)/));

const badKind = mutated((edit) => edit(L1, (d) => { d.exercises[2].kind = 'bogus'; }));
check('unknown exercise kind is an error', hasErr(badKind, /Unknown exercise kind/));
const badByGender = mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'type_ar').answersByGender = { x: [] }; }));
check('answersByGender validated', hasErr(badByGender, /Invalid gender key/) && hasErr(badByGender, /non-empty array/));
const selectNoAnswer = mutated((edit) => edit(L2, (d) => {
  const line = d.exercises.find((e) => e.kind === 'dialogue').lines.find((l) => l.userTask === 'select');
  delete line.answer;
}));
check('dialogue select without answer is an error', hasErr(selectNoAnswer, /requires answer index/));
const selectOob = mutated((edit) => edit(L2, (d) => {
  d.exercises.find((e) => e.kind === 'dialogue').lines.find((l) => l.userTask === 'select').answer = 5;
}));
check('dialogue select answer out of range is an error', hasErr(selectOob, /requires answer index/));
const badAnswer = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'read_select').answer = 9; }));
check('read_select answer out of range is an error', hasErr(badAnswer, /answer must be an index/));

console.log('item 5: intro_card per newItem');
const noIntro = mutated((edit) => edit(L2, (d) => {
  d.exercises = d.exercises.filter((e) => e.kind !== 'intro_card');
  d.exercises.push({ kind: 'speak', target: { ar: 'مرحبا', heTranslit: 'marhaba' } });
}));
check('newItem without intro_card is an error', hasErr(noIntro, /newItem w\.salam has no intro_card/));
const otherIntro = mutated((edit) => edit(L2, (d) => { d.exercises[0].item = 'w.marhaba'; }));
check('intro_card for a different item does not count', hasErr(otherIntro, /newItem w\.salam has no intro_card/));
const late = mutated((edit) => edit(L2, (d) => {
  const [intro, ...rest] = d.exercises;
  d.exercises = [...rest, intro];
}));
check('using a newItem before its intro_card is an error', hasErr(late, /before its intro_card/));

console.log('item 6: dialogue speakers');
const badSpeaker = mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'dialogue').lines[0].speaker = 'nobody'; }));
check('unknown dialogue speaker is an error', hasErr(badSpeaker, /Unknown speaker "nobody"/));
const badCheckpoint = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => {
  d.checkpoint = { promptHe: 'x', rubricHe: [], turns: [{ speaker: 'ghost', text: { ar: 'مرحبا', heTranslit: 'marhaba' } }] };
}));
check('unknown checkpoint speaker is an error', hasErr(badCheckpoint, /Unknown speaker "ghost"/));

console.log('item 6b: speaker cap');
const extraIds = ['omar', 'a', 'b', 'c', 'd', 'e'];
const tooManySpeakers = mutated((edit) => {
  edit('characters.yaml', (d) => {
    for (const id of extraIds) d.characters.push({ id, name: id, gender: 'm', voiceIds: [id] });
  });
  edit(L2, (d) => {
    const lines = d.exercises.find((e) => e.kind === 'dialogue').lines;
    for (const id of extraIds) lines.push({ speaker: id, text: { ar: 'مرحبا', heTranslit: 'marhaba' } });
  });
});
check('dialogue with more speakers than the cast is an error', hasErr(tooManySpeakers, /max 2 so the learner can follow/));
const threeCp = mutated((edit) => {
  edit('characters.yaml', (d) => {
    for (const id of extraIds) d.characters.push({ id, name: id, gender: 'm', voiceIds: [id] });
  });
  edit('units/u01-test/unit.yaml', (d) => {
    d.checkpoint = {
      promptHe: 'x',
      rubricHe: [],
      turns: [
        { speaker: 'sara', text: { ar: 'مرحبا', heTranslit: 'marhaba' } },
        { speaker: 'user', text: { ar: 'أهلا', heTranslit: 'ahlan' } },
        ...extraIds.map((id) => ({ speaker: id, text: { ar: 'مرحبا', heTranslit: 'marhaba' } })),
      ],
    };
  });
});
check('checkpoint with more speakers than the cast is an error', hasErr(threeCp, /max 2 so the learner can follow/));

console.log('misc');
const noTranslit = mutated((edit) => edit(L1, (d) => { delete d.exercises.find((e) => e.kind === 'read_select').prompt.heTranslit; }));
check('missing heTranslit is an error', hasErr(noTranslit, /missing heTranslit/));
const noHebrewInTranslit = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'read_select').prompt.heTranslit = '—'; }));
check('heTranslit without Hebrew letters is an error', hasErr(noHebrewInTranslit, /must contain at least one Hebrew letter/));
const arabicDiacriticsInTranslit = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'read_select').prompt.heTranslit = 'מַרְחַבַّا'; }));
check('heTranslit with Arabic diacritics is an error', hasErr(arabicDiacriticsInTranslit, /must not contain Arabic diacritics/));
const missingDir = run(path.join(here, 'fixtures', 'does-not-exist'));
check('missing content dir exits 2', missingDir.code === 2);

const hasWarn = (r, re) => r.json && r.json.warnings.some((e) => re.test(e.message));

console.log('item 7: token composition + translit warnings');
const badToken = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'speak').target = { ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' };
}));
check('unknown lesson Arabic stem is a warning (not error)', badToken.code === 0 && hasWarn(badToken, /not composed of known/) &&
  !(badToken.json.errors || []).some((e) => /not composed of known/.test(e.message)));
const knownToken = mutated((edit) => edit(L1, (d) => {
  // مرحبا is a known lexicon stem at u01.l1
  d.exercises.find((e) => e.kind === 'speak').target = { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' };
}));
check(
  'known lexicon stem does not warn on composition',
  !knownToken.json.warnings.some((w) => /not composed of known/.test(w.message) && /"مرحبا"/.test(w.message)),
);

const badHe = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'read_select').prompt = { ar: 'مرحبا', heTranslit: 'בננה' };
}));
check('heTranslit mismatch is a warning (not error)', badHe.code === 0 && hasWarn(badHe, /heTranslit mismatch/) &&
  !(badHe.json.errors || []).some((e) => /heTranslit mismatch/.test(e.message)));
const overrideOk = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'read_select').prompt = {
    ar: 'أهلين', heTranslit: 'בננה', translitOverride: true,
  };
}));
check(
  'translitOverride skips heTranslit mismatch warning',
  !overrideOk.json.warnings.some((w) => /أهلين/.test(w.message) && /heTranslit mismatch/.test(w.message)),
);
const msaExempt = mutated((edit) => edit('lexicon/items.yaml', (d) => {
  d.items[2].msaContrast = { ar: 'لماذا', note: 'MSA only in contrast' };
}));
check(
  'msaContrast tree is exempt from translit comparison',
  !msaExempt.json.warnings.some((w) => /لماذا/.test(w.message)),
);

console.log('item 8: lexicon importance (ADR 0008 §2)');
const lexFiles = ['lexicon/items.yaml', 'lexicon/items.frames.yaml'];
const withImportance = (value) => (edit) => lexFiles.forEach((f) => edit(f, (d) => { d.items.forEach((it) => { it.importance = value; }); }));
const impWarnings = (r) => r.json.warnings.filter((w) => /importance missing/.test(w.message));
check('item without importance is a warning (not an error)', v.code === 0 && impWarnings(v).length > 0 && !hasErr(v, /importance/));
check('the warning names the item', impWarnings(v).some((w) => /\(w\.marhaba\)/.test(w.path)));
const allImp = mutated(withImportance(2));
check('importance on every item silences the warning', allImp.code === 0 && impWarnings(allImp).length === 0, JSON.stringify(allImp.json && allImp.json.warnings.slice(0, 2)));
const oneImp = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].importance = 1; }));
check('only the items still missing importance warn', impWarnings(oneImp).length === impWarnings(v).length - 1 && !impWarnings(oneImp).some((w) => /\(w\.marhaba\)/.test(w.path)));
for (const ok of [1, 3, 5]) {
  const r = mutated(withImportance(ok));
  check(`importance ${ok} is accepted`, r.code === 0 && !hasErr(r, /importance/));
}
for (const bad of [0, 6, 2.5, -1, '2', null, true]) {
  const r = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].importance = bad; }));
  check(`importance ${JSON.stringify(bad)} is an error`, r.code === 1 && hasErr(r, /importance must be an integer 1-5/) &&
    r.json.errors.some((e) => /\(w\.marhaba\)/.test(e.path)));
}

console.log('fill_gap meaningHe is required');
const gap = (d) => d.exercises.find((e) => e.kind === 'fill_gap');
const gapErrors = (r) => r.json.errors.filter((e) => /meaningHe/.test(e.path) || /meaningHe/.test(e.message));
check('valid fixture fill_gap exercises all carry meaningHe', v.code === 0 && gapErrors(v).length === 0);
for (const [label, value] of [['missing', undefined], ['empty', ''], ['blank', '   ']]) {
  const r = mutated((edit) => edit(L1, (d) => { if (value === undefined) delete gap(d).meaningHe; else gap(d).meaningHe = value; }));
  check(`fill_gap with ${label} meaningHe is an error`, r.code === 1 && hasErr(r, /fill_gap needs a non-empty meaningHe/) &&
    r.json.errors.some((e) => /exercises\[\d+\]\.meaningHe$/.test(e.path)), JSON.stringify(r.json && r.json.errors.slice(0, 2)));
}

console.log('read_select/listen_select: fragment options for a multi-sentence prompt (warning)');
const TWO = { ar: 'سلامتك. روحي عند الدكتور', heTranslit: 'סַלַאמְתַכּ. רוּחִי עִנְד אִדֹּכְּתוֹר' };
const fragWarn = (r) => r.json.warnings.filter((w) => /each option should translate the whole prompt/.test(w.message));
const twoSentences = (options) => mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'read_select');
  ex.prompt = TWO; ex.options = options; ex.answer = 0;
}));
const frag = twoSentences(['get well', 'and go home']);
check('two-sentence prompt with only short options warns (exit stays 0)', frag.code === 0 && fragWarn(frag).length === 1 && frag.json.errors.length === 0,
  JSON.stringify([frag.code, frag.json && frag.json.errors.slice(0, 3), frag.json && frag.json.warnings.filter((w) => !/importance/.test(w.message)).slice(0, 3)]));
check('the warning is on the exercise', fragWarn(frag).every((w) => /^exercises\[\d+\]$/.test(w.path)));
const whole = twoSentences(['get well. go to the doctor', 'have lunch. close the door']);
check('whole-utterance options (four words) do not warn', whole.code === 0 && fragWarn(whole).length === 0);
const oneLong = twoSentences(['get well', 'she is going to the doctor today']);
check('one option longer than 3 words silences the warning', oneLong.code === 0 && fragWarn(oneLong).length === 0);
const oneSentence = mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'read_select');
  ex.prompt = { ar: 'سلامتك', heTranslit: 'סַלַאמְתַכּ' }; ex.options = ['get well', 'goodbye']; ex.answer = 0;
}));
check('single-sentence prompt with short options does not warn', fragWarn(oneSentence).length === 0);
const listenFrag = mutated((edit) => edit(L1, (d) => {
  const i = d.exercises.findIndex((e) => e.kind === 'read_select');
  d.exercises[i] = { kind: 'listen_select', prompt: TWO, options: ['get well', 'and go home'], answer: 0 };
}));
check('listen_select with an ArText two-sentence prompt warns too', listenFrag.code === 0 && fragWarn(listenFrag).length === 1);

const genderedVariants = mutated((edit) => edit(L1, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'read_select');
  ex.prompt = { ar: 'شو اسمَك؟ / شو اسمِك؟', heTranslit: 'שוּ אִסְמַכּ? / שוּ אִסְמִכּ?' }; ex.options = ['get well', 'goodbye']; ex.answer = 0;
}));
check('"A؟ / B؟" masculine/feminine variants count as one sentence (no warning)', fragWarn(genderedVariants).length === 0);

console.log('heExamples: per-example Hebrew of a " · " list');
const heItem = (extra = {}, text = { ar: 'أنا هون · أنا هناك', heTranslit: 'אַנַא הוֹן · אַנַא הֻנַאכּ' }) => ({
  id: 'g.demo_list', kind: 'grammar', importance: 3, text, he: ['x'], reviewStatus: 'draft', introducedIn: 'u01.l1', audio: [], ...extra,
});
const withItem = (item) => mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items.push(item); }));
const heErr = (r) => r.json.errors.filter((e) => /heExamples/.test(e.message));
const heWarn = (r) => r.json.warnings.filter((w) => /heExamples/.test(w.message));
check('valid fixture has no heExamples errors or warnings', v.code === 0 && heErr(v).length === 0 && heWarn(v).length === 0);
const heOk = withItem(heItem({ heExamples: ['אני כאן', 'אני שם'] }));
check('heExamples matching the example count passes without warning', heOk.code === 0 && heErr(heOk).length === 0 && heWarn(heOk).length === 0, JSON.stringify(heOk.json && heOk.json.errors.slice(0, 2)));
const heNone = withItem(heItem());
check('a " · " item without heExamples warns (exit stays 0)', heNone.code === 0 && heWarn(heNone).length === 1 && /\(g\.demo_list\)/.test(heWarn(heNone)[0].path), JSON.stringify(heWarn(heNone)));
const heShort = withItem(heItem({ heExamples: ['אני כאן'] }));
check('too few heExamples is an error', heShort.code === 1 && heErr(heShort).length === 1 && /1 entr.* 2 example/.test(heErr(heShort)[0].message), JSON.stringify(heErr(heShort)));
const heLong = withItem(heItem({ heExamples: ['א', 'ב', 'ג'] }));
check('too many heExamples is an error', heLong.code === 1 && heErr(heLong).length === 1);
for (const [label, value] of [['empty', ''], ['blank', '   '], ['non-string', 5]]) {
  const r = withItem(heItem({ heExamples: ['אני כאן', value] }));
  check(`${label} heExamples entry is an error`, r.code === 1 && heErr(r).some((e) => /empty|string/.test(e.message)), JSON.stringify(heErr(r)));
}
const heNotList = withItem(heItem({ heExamples: 'אני כאן' }));
check('heExamples that is not a list is an error', heNotList.code === 1 && heErr(heNotList).length === 1);
const heSingle = withItem(heItem({ heExamples: ['אני כאן'] }, { ar: 'أنا هون', heTranslit: 'אַנַא הוֹן' }));
check('heExamples on an item whose Arabic has no " · " is an error', heSingle.code === 1 && heErr(heSingle).some((e) => /no " · "/.test(e.message)), JSON.stringify(heErr(heSingle)));
const heSingleNoWarn = withItem(heItem({}, { ar: 'أنا هون', heTranslit: 'אַנַא הוֹן' }));
check('a single-phrase item needs no heExamples (no warning)', heWarn(heSingleNoWarn).length === 0);
const genderM = { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · ב' };
const genderF3 = { ar: 'أنا تعبانة · أنا مبسوطة · أنا زعلانة', heTranslit: 'א · ב · ג' };
const heGender = withItem(heItem({ heExamples: ['עייף', 'שמח'] }, { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · ב', byGender: { m: genderM, f: genderF3 } }));
check('every byGender variant must have the same example count as heExamples', heGender.code === 1 && heErr(heGender).some((e) => /byGender\.f/.test(e.message)), JSON.stringify(heErr(heGender)));
const heGenderOk = withItem(heItem({ heExamples: ['עייף', 'שמח'] }, { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · ב', byGender: { m: genderM, f: { ar: 'أنا تعبانة · أنا مبسوطة', heTranslit: 'א · ב' } } }));
check('one heExamples list serves both byGender variants of equal length', heGenderOk.code === 0 && heErr(heGenderOk).length === 0 && heWarn(heGenderOk).length === 0, JSON.stringify(heErr(heGenderOk)));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
