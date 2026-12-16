#!/usr/bin/env node
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse, stringify } from 'yaml';
import { validate, EXERCISE_KINDS as ALL_KINDS, MSA_CONTRAST_CUE } from './index.mjs';
import { checkTranslitTree } from './translit-check.mjs';
import { tokenKnown } from './tokens.mjs';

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

/**
 * Same result shape as `run`, without a process per case (about 300 mutated copies; process start-up dominates).
 * The CLI itself (exit codes, --json, human output) is covered by `run` on the two fixtures.
 */
function runInProcess(dir, options) {
  const report = validate(dir, options);
  const json = JSON.parse(JSON.stringify({ ok: report.errors.length === 0, errorCount: report.errors.length, warningCount: report.warnings.length, errors: report.errors, warnings: report.warnings }));
  return { code: report.errors.length ? 1 : 0, json, stdout: '', stderr: '' };
}

/** Copy the valid fixture to a temp dir, apply `mutate(read, write)`, run the validator. */
function mutated(mutate, options) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-'));
  fs.cpSync(validDir, tmp, { recursive: true });
  const edit = (rel, fn) => {
    const p = path.join(tmp, rel);
    const data = parse(fs.readFileSync(p, 'utf-8'));
    const out = fn(data);
    fs.writeFileSync(p, stringify(out === undefined ? data : out));
  };
  mutate(edit, tmp);
  try { return runInProcess(tmp, options); } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

const isPlainText = (t) => t && typeof t === 'object' && typeof t.ar === 'string';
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
const cvEarly = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.characterVoices = true; }));
check('characterVoices before u27 is accepted (ADR 0015 §1c)', !hasErr(cvEarly, /characterVoices/), JSON.stringify(cvEarly.json?.errors));
const cvNotBool = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.characterVoices = 'yes'; }));
check('characterVoices must be a boolean', hasErr(cvNotBool, /characterVoices must be true or false/));
const cvMissing = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.id = 'u27'; }));
check('a unit from u27 on without characterVoices is an error', hasErr(cvMissing, /from u27 on sets characterVoices: true/));
const cvLate = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.id = 'u27'; d.characterVoices = true; }));
check('characterVoices on u27 is accepted', !hasErr(cvLate, /characterVoices/));
const cvOff = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.characterVoices = false; }));
check('characterVoices: false is fine anywhere', cvOff.code === 0, JSON.stringify(cvOff.json?.errors));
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

const glossOk = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'read_select').prompt.glosses = [{ ar: d.exercises.find((e) => e.kind === 'read_select').prompt.ar.split(' ')[0], he: 'שלום' }];
}));
check('a gloss span that is a word run of the text passes (ADR 0020)', glossOk.code === 0);
const glossBad = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'read_select').prompt.glosses = [{ ar: 'كنت بشتغل', he: 'הייתי עובד' }];
}));
check('a gloss span not in the text is caught', hasErr(glossBad, /gloss span "كنت بشتغل" is not a run of whole words/));
const glossNoHe = mutated((edit) => edit(L1, (d) => {
  const p = d.exercises.find((e) => e.kind === 'read_select').prompt;
  p.glosses = [{ ar: p.ar.split(' ')[0], he: '' }];
}));
check('a gloss span without he is caught', hasErr(glossNoHe, /a gloss span is \{ar, he\}/));

const speakerOk = mutated((edit) => edit(L2, (d) => {
  d.exercises.find((e) => e.kind === 'speak_respond').questionAudio.speaker = 'sara';
  d.exercises.find((e) => e.kind === 'speak_respond').expected[0].speaker = 'm';
}));
check('a text speaker that is a character or m / f passes (ADR 0015 §1b)', speakerOk.code === 0, JSON.stringify(speakerOk.json?.errors));
const speakerBad = mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'speak_respond').questionAudio.speaker = 'user'; }));
check('a text speaker that is no gendered character is caught', hasErr(speakerBad, /speaker "user" must be m, f or a character/));
const speakerItem = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].text.speaker = 'sara'; }));
check('a speaker on a lexicon item is caught', hasErr(speakerItem, /speaker belongs on a text a character says in a lesson/));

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
console.log('ADR 0013/0014: lesson length per type and story lessons');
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
// ADR 0014 (2026-10-13): the ADR 0013 form of a story lesson (a dialogue first, 6-10 exercises) is now an error.
const oldStory = asType('story', (dlg) => [dlg, spk(), spk(), sel(), sel(), sel()]);
check('a story lesson in the old form (dialogue first) is an error', hasErr(oldStory, /story lesson must hold exactly/), JSON.stringify(oldStory.json.errors));
const inReal = asType('real_life', () => [
  { kind: 'story', titleHe: 't', sceneHe: 's', lines: [] }, ...Array.from({ length: 7 }, (_, i) => (i % 2 ? sel() : spk())),
]);
check('a story exercise outside a story lesson is an error', hasErr(inReal, /only allowed in a lesson of type story/), JSON.stringify(inReal.json.errors));

const badKind = mutated((edit) => edit(L1, (d) => { d.exercises[2].kind = 'bogus'; }));
check('unknown exercise kind is an error', hasErr(badKind, /Unknown exercise kind/));
const badByGender = mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'type_ar').answersByGender = { x: [] }; }));
check('answersByGender validated', hasErr(badByGender, /Invalid gender key/) && hasErr(badByGender, /non-empty array/));
const byGenderOnly = mutated((edit) => edit(L2, (d) => {
  const ex = d.exercises.find((e) => e.kind === 'type_ar');
  ex.answersByGender = { m: ex.answers, f: ex.answers };
  delete ex.answers;
}));
check('type_ar with answersByGender but no answers is an error (Zod answers.min(1))', hasErr(byGenderOnly, /type_ar needs non-empty answers/), JSON.stringify(byGenderOnly.json.errors.slice(0, 3)));
const bareLexicon = mutated((edit) => edit('lexicon/items.yaml', (d) => d.items));
check('a lexicon file that is a bare list is an error (build-content needs { items })', hasErr(bareLexicon, /must be an object with a "items" list/));
const bareCharacters = mutated((edit) => edit('characters.yaml', (d) => d.characters));
check('a characters file that is a bare list is an error (build-content needs { characters })', hasErr(bareCharacters, /must be an object with a "characters" list/));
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

const indirectSpeak = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'speak').promptHe = 'אמרו שאתם מברכים'; }));
check('a speak promptHe in reported speech is an error', hasErr(indirectSpeak, /speak promptHe must be/));
const directSpeak = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'speak').promptHe = 'אמרו בקול: שלום'; }));
check('a speak promptHe "<instruction>: <meaning>" passes', !hasErr(directSpeak, /speak promptHe must be/));

// Ben's report on u08.l10 (2026-12-14): a speak_respond prompt that only says "answer" leaves the answer open.
const respondWith = (promptHe) => mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'speak_respond').promptHe = promptHe; }));
for (const bare of ['סמירה שואלת מה הרמה שלך בערבית. {ענה|עני} לה.', 'מישהו אומר לך "בוקר טוב". {ענה|עני}.', 'חברים מזמינים אותך לים. {ענה|עני} בקול, בהתלהבות.', 'חבר מספר שנמאס לו. {עודד|עודדי} אותו בקול.', 'עברת לבית חדש. ענו לו.']) {
  check(`a speak_respond promptHe ending "${bare.split('. ').pop()}" is an error`, hasErr(respondWith(bare), /speak_respond promptHe ends with a bare instruction/));
}
for (const told of ['סמירה שואלת מה הרמה שלך בערבית. {ענה|עני} לה: הרמה שלי טובה.', 'כרים אומר לך {ar:نعيما}. {ענה|עני} לו בתשובה הקבועה.', '{ענה|עני} במשפט אחד: לאן כרים נוסע?', 'שואלים אם זה קרוב מכאן. {ענה|עני} שזה לא רחוק.']) {
  check(`a speak_respond promptHe that says what to answer passes ("${told}")`, !hasErr(respondWith(told), /speak_respond promptHe ends with a bare instruction/));
}

// Ben's report on مشوار (2026-12-13): the player already shows "{כתוב|כתבי} בערבית" above a type_ar prompt.
const typeWith = (promptHe) => mutated((edit) => edit(L2, (d) => { d.exercises.find((e) => e.kind === 'type_ar').promptHe = promptHe; }));
check('a type_ar promptHe that opens with "{כתוב|כתבי}" is an error', hasErr(typeWith('{כתוב|כתבי}: סידור (נסיעה קצרה)'), /type_ar promptHe must not start/));
check('a type_ar promptHe that is the meaning alone passes', !hasErr(typeWith('סידור (נסיעה קצרה)'), /type_ar promptHe must not start/));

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
  d.exercises.find((e) => e.kind === 'read_select').prompt = { ar: 'مرحبا', heTranslit: 'בּננה' };
}));
check('heTranslit mismatch is a warning (not error)', badHe.code === 0 && hasWarn(badHe, /heTranslit mismatch/) &&
  !(badHe.json.errors || []).some((e) => /heTranslit mismatch/.test(e.message)));
const overrideOk = mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'read_select').prompt = {
    ar: 'أهلين', heTranslit: 'בּננה', translitOverride: true,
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

console.log('a lesson with no listening exercise (warning, I26)');
const noListenWarn = (r) => r.json.warnings.filter((w) => /no listening exercise/.test(w.message));
check('the valid fixture has a listening exercise in every lesson: no warning', noListenWarn(v).length === 0, JSON.stringify(noListenWarn(v)));
const noListen = mutated((edit) => edit(L1, (d) => { d.exercises = d.exercises.map((e) => {
  if (e.kind === 'listen_select') return { ...e, kind: 'read_select' };
  if (e.kind === 'listen_type') return { kind: 'type_ar', promptHe: 'שלום', answers: e.answers };
  return e;
}); }));
check('a lesson without listen_select or listen_type warns (exit stays 0)', noListen.code === 0 && noListenWarn(noListen).length === 1 &&
  noListenWarn(noListen).every((w) => w.path === 'exercises'), JSON.stringify([noListen.code, noListen.json && noListen.json.errors.slice(0, 2), noListenWarn(noListen)]));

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
  id: 'g.demo_list', kind: 'grammar', importance: 3, text, he: ['x'], reviewStatus: 'draft', introducedIn: 'u01.l9', audio: [], ...extra,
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
const genderM = { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · בּ' };
const genderF3 = { ar: 'أنا تعبانة · أنا مبسوطة · أنا زعلانة', heTranslit: 'א · בּ · ג' };
const heGender = withItem(heItem({ heExamples: ['עייף', 'שמח'] }, { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · בּ', byGender: { m: genderM, f: genderF3 } }));
check('every byGender variant must have the same example count as heExamples', heGender.code === 1 && heErr(heGender).some((e) => /byGender\.f/.test(e.message)), JSON.stringify(heErr(heGender)));
const heGenderOk = withItem(heItem({ heExamples: ['עייף', 'שמח'] }, { ar: 'أنا تعبان · أنا مبسوط', heTranslit: 'א · בּ', byGender: { m: genderM, f: { ar: 'أنا تعبانة · أنا مبسوطة', heTranslit: 'א · בּ' } } }));
check('one heExamples list serves both byGender variants of equal length', heGenderOk.code === 0 && heErr(heGenderOk).length === 0 && heWarn(heGenderOk).length === 0, JSON.stringify(heErr(heGenderOk)));

console.log('ADR 0014: the story exercise and the story lesson');
const ST = (ar, heTranslit = 'אלסלאמ') => ({ ar, heTranslit });
const sline = (speaker, ar, extra = {}) => ({ speaker, text: ST(ar), phrases: [{ ar, he: 'x' }], ...extra });
/** A valid story: 9 lines, speakers sara and omar, one narrator line; checks: meaning (1), reply (2), build (5). */
const validStory = () => ({
  kind: 'story',
  titleHe: 'כותרת',
  sceneHe: 'סצנה',
  lines: [
    sline('narrator', 'السلام مرحبا'),
    sline('sara', 'السلام', { check: { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 1 } }),
    sline('omar', 'مرحبا', { check: { kind: 'reply', distractors: [ST('كيفك'), ST('بخير')] } }),
    sline('sara', 'كيفك'),
    sline('omar', 'بخير'),
    sline('sara', 'مرحبا السلام مرحبا', { check: { kind: 'build', distractors: ['بخير'] } }),
    sline('omar', 'السلام'),
    sline('sara', 'مرحبا'),
    sline('omar', 'بخير'),
  ],
});
const withOmar = (edit) => edit('characters.yaml', (d) => { d.characters.push({ id: 'omar', name: 'عمر', gender: 'm', voiceIds: ['omar_m'], avatar: 'omar.png' }); });
/** l2 rewritten as a story lesson [story, translate_select, speak_respond]; `fix(story, lesson)` mutates the fixture. */
const storyLesson = (fix = () => {}, extraEdit = () => {}) => mutated((edit, tmp) => {
  withOmar(edit);
  // l2 no longer introduces w.salam, so the item must not name it as its lesson (T5).
  edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.salam').introducedIn = 'u01.l9'; });
  extraEdit(edit, tmp);
  edit(L2, (d) => {
    const q = d.exercises.find((e) => e.kind === 'translate_select');
    const sr = d.exercises.find((e) => e.kind === 'speak_respond');
    const story = validStory();
    d.type = 'story'; d.newItems = []; d.reviewItems = ['w.marhaba'];
    d.exercises = [story, q, sr];
    fix(story, d);
  });
});
const okStory = storyLesson();
check('a valid story lesson passes', okStory.code === 0, JSON.stringify(okStory.json.errors));
check('a story lesson of 3 counted exercises needs no 6-10 length and no production ratio', !hasErr(okStory, /must be|Production exercises|besides the dialogue/));
const withTip = storyLesson((s, d) => d.exercises.unshift({ kind: 'tip_card', titleHe: 't', bodyHe: 'b' }));
check('a tip_card may precede the story', withTip.code === 0, JSON.stringify(withTip.json.errors));
const lessonShape = (build) => storyLesson((s, d) => { d.exercises = build(s, d); });
const rs = () => ({ kind: 'read_select', prompt: ST('مرحبا'), options: ['a', 'b'], answer: 0 });
const sp = () => ({ kind: 'speak_respond', questionAudio: ST('كيفك'), expected: [ST('بخير')], promptHe: 'p' });
check('story lesson with read_select as the question passes', lessonShape((s) => [s, rs(), sp()]).code === 0);
check('story lesson without the closing speak_respond is an error', hasErr(lessonShape((s) => [s, rs()]), /story lesson must hold exactly/));
check('story lesson without the question is an error', hasErr(lessonShape((s) => [s, sp()]), /story lesson must hold exactly/));
check('story lesson in the wrong order is an error', hasErr(lessonShape((s) => [rs(), s, sp()]), /story lesson must hold exactly/));
check('story lesson with an extra exercise is an error', hasErr(lessonShape((s) => [s, rs(), rs(), sp()]), /story lesson must hold exactly/));
check('story lesson with a speak instead of speak_respond is an error', hasErr(lessonShape((s) => [s, rs(), { kind: 'speak', target: ST('مرحبا') }]), /story lesson must hold exactly/));
// ADR 0032: long input from Section 5.
const sec5 = (edit) => edit('units/u01-test/unit.yaml', (d) => { d.section = 5; });
const longStory = (fix) => storyLesson(fix, sec5);
check('listen: true is an error before Section 5', hasErr(storyLesson((s) => { s.listen = true; }), /is for Section 5 on/));
check('listen: true passes in Section 5', longStory((s) => { s.listen = true; }).code === 0, JSON.stringify(longStory((s) => { s.listen = true; }).json.errors));
{
  // ADR 0028 §2 (Ben, 2026-11-29): from Section 5 a listening prompt is a sentence of 4+ words, also in the intro lesson.
  const short = /listening prompt is a sentence of at least 4 words/;
  const before = run(validDir);
  check('a word as a listening prompt is no warning before Section 5', !hasWarn(before, short));
  // The fixture renamed u01 → u35 (the rule is for units written after it).
  const asU34 = (tmp) => { for (const f of fs.readdirSync(tmp, { recursive: true })) { const p = path.join(tmp, f); if (/\.ya?ml$/.test(f) && fs.statSync(p).isFile()) fs.writeFileSync(p, fs.readFileSync(p, 'utf-8').replace(/\bu01\b/g, 'u35')); } };
  check('a word as a listening prompt is no warning in a Section 5 unit before u35', !hasWarn(mutated((edit) => sec5(edit)), short));
  const sec5only = mutated((edit, tmp) => { asU34(tmp); sec5(edit); });
  check('a word as a listening prompt warns from Section 5', hasWarn(sec5only, short) && sec5only.json.warnings.filter((w) => short.test(w.message)).some((w) => /listen_type/.test(w.message)), JSON.stringify(sec5only.json.warnings.map((w) => w.message)));
  const sentence = mutated((edit, tmp) => { asU34(tmp); sec5(edit); edit(L1, (d) => { for (const e of d.exercises) { if (e.kind === 'listen_select') e.prompt = { ar: 'مرحبا مرحبا مرحبا مرحبا', heTranslit: 'מַרְחַבַּא מַרְחַבַּא מַרְחַבַּא מַרְחַבַּא' }; } }); });
  check('a 4-word sentence as a listening prompt passes in Section 5', !sentence.json.warnings.some((w) => short.test(w.message) && w.file.includes('l1.yaml') && /listen_select/.test(w.message)), JSON.stringify(sentence.json.warnings.filter((w) => short.test(w.message))));
}
check('a Section 5 story lesson may ask two questions', longStory((s, d) => { d.exercises.splice(2, 0, rs()); }).code === 0);
check('a Section 5 story lesson may not ask four questions', hasErr(longStory((s, d) => { d.exercises.splice(2, 0, rs(), rs(), rs()); }), /story lesson must hold exactly/));
check('a Section 5 story may have 20 lines and three speakers', (() => {
  const r = longStory((s) => { for (let i = 0; i < 11; i++) s.lines.push(sline(i % 2 ? 'sara' : 'omar', 'مرحبا')); s.lines[10].speaker = 'narrator'; });
  return r.code === 0 || !hasErr(r, /lines \(must be|speakers besides/);
})());
check('a Section 5 story of 41 lines is an error', hasErr(longStory((s) => { for (let i = 0; i < 32; i++) s.lines.push(sline('sara', 'مرحبا')); }), /lines \(must be 8-40\)/));
check('a long story needs a check for every 10 lines', hasErr(longStory((s) => { for (let i = 0; i < 26; i++) s.lines.push(sline('sara', 'مرحبا')); }), /checks \(must be 4-8\)/));
check('a monologue of one speaker passes in Section 5', (() => {
  const r = longStory((s) => { for (const l of s.lines) if (l.speaker === 'omar') { l.speaker = 'sara'; if (l.check?.kind === 'reply') l.check = { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 }; } });
  return !hasErr(r, /speakers besides|must have exactly 2/);
})());
check('story lesson with newItems is an error', hasErr(storyLesson((s, d) => { d.newItems = ['w.salam']; }), /story lesson must have empty newItems/));
check('story lesson with an intro_card is an error', hasErr(storyLesson((s, d) => d.exercises.push({ kind: 'intro_card', item: 'w.salam' })), /must not contain intro_card/));
check('story exercise is not allowed when course.yaml does not enable it', hasErr(storyLesson(() => {}, (e, tmp) => fs.writeFileSync(path.join(tmp, 'course.yaml'), stringify({ enabledExerciseKinds: ['read_select', 'translate_select', 'speak_respond', 'listen_select', 'tile_build', 'type_ar', 'listen_type', 'intro_card', 'speak', 'dialogue', 'fill_gap', 'match_pairs', 'what_would_you_say', 'tile_build_he', 'type_translit', 'grammar_tip', 'tip_card'] }))), /Exercise kind "story" is not enabled/));
check('story exercise passes when course.yaml enables it', storyLesson(() => {}, (e, tmp) => fs.writeFileSync(path.join(tmp, 'course.yaml'), stringify({ enabledExerciseKinds: ['story', 'read_select', 'translate_select', 'speak_respond', 'listen_select', 'tile_build', 'type_ar', 'listen_type', 'intro_card', 'speak', 'dialogue', 'fill_gap', 'match_pairs', 'what_would_you_say', 'tile_build_he', 'type_translit', 'grammar_tip', 'tip_card'] }))).code === 0);


const errs = (r, re) => (r.json ? r.json.errors.filter((e) => re.test(e.message)) : []);
const bad = (label, fix, re) => { const r = storyLesson(fix); check(label, hasErr(r, re), JSON.stringify(r.json && r.json.errors)); };
const good = (label, fix, re) => { const r = storyLesson(fix); check(label, !hasErr(r, re), JSON.stringify(errs(r, re))); };
const extra = (n, speaker = 'sara') => Array.from({ length: n }, () => sline(speaker, 'مرحبا'));

bad('story with 7 lines is an error (8-12)', (s) => { s.lines.splice(7, 2); }, /story has 7 lines/);
good('story with 8 lines passes the lines rule', (s) => { s.lines.pop(); }, /story has \d+ lines/);
good('story with 12 lines passes the lines rule', (s) => { s.lines.push(...extra(3, 'omar')); }, /story has \d+ lines/);
bad('story with 13 lines is an error (8-12)', (s) => { s.lines.push(...extra(4, 'omar')); }, /story has 13 lines/);

bad('story with a third speaker is an error', (s) => { s.lines[7].speaker = 'sara'; s.lines[8].speaker = 'user'; }, /exactly 2 speakers|Unknown speaker "user"/);
bad('story with one speaker besides narrator is an error', (s) => { s.lines.forEach((l) => { if (l.speaker === 'omar') l.speaker = 'sara'; }); delete s.lines[2].check; s.lines[3].check = { kind: 'reply', distractors: [ST('كيفك'), ST('بخير')] }; }, /exactly 2 speakers besides narrator \(has 1/);
bad('story speaker that is not in characters.yaml is an error', (s) => { s.lines[8].speaker = 'nobody'; }, /Unknown speaker "nobody"/);
good('story with 3 narrator lines passes the narrator rule', (s) => { s.lines[3].speaker = 'narrator'; s.lines[4].speaker = 'narrator'; }, /narrator lines/);
bad('story with 4 narrator lines is an error (max 3)', (s) => { s.lines[3].speaker = 'narrator'; s.lines[4].speaker = 'narrator'; s.lines[7].speaker = 'narrator'; }, /4 narrator lines/);

bad('story with 1 check is an error (2-4)', (s) => { delete s.lines[5].check; delete s.lines[2].check; }, /story has 1 checks/);
good('story with 4 checks passes the checks rule', (s) => { s.lines[7].check = { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 }; }, /story has \d+ checks/);
bad('story with 5 checks is an error (2-4)', (s) => { s.lines[7].check = { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 }; s.lines[8].check = { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 }; }, /story has 5 checks/);
bad('story with only 1 check that is not build is an error', (s) => { s.lines[2].check = { kind: 'build' }; }, /at least 2 checks that are not build \(has 1\)/);
good('story with 2 non-build checks and a build passes', () => {}, /not build/);

bad('meaning with 2 options is an error', (s) => { s.lines[1].check.optionsHe = ['a', 'b']; }, /meaning check needs 3-4/);
good('meaning with 4 options passes', (s) => { s.lines[1].check.optionsHe = ['a', 'b', 'c', 'd']; }, /meaning check/);
bad('meaning with 5 options is an error', (s) => { s.lines[1].check.optionsHe = ['a', 'b', 'c', 'd', 'e']; }, /meaning check needs 3-4/);
bad('meaning with an answer out of range is an error', (s) => { s.lines[1].check.answer = 3; }, /meaning check answer must be an index/);
bad('meaning with an empty option is an error', (s) => { s.lines[1].check.optionsHe = ['a', '', 'c']; }, /meaning check needs 3-4 non-empty/);

bad('reply with 1 distractor is an error', (s) => { s.lines[2].check.distractors = [ST('كيفك')]; }, /reply check needs 2-3 distractors \(has 1\)/);
good('reply with 3 distractors passes', (s) => { s.lines[2].check.distractors.push(ST('مرحبا')); }, /reply check/);
bad('reply with 4 distractors is an error', (s) => { s.lines[2].check.distractors.push(ST('مرحبا'), ST('بخير')); }, /reply check needs 2-3 distractors \(has 4\)/);
bad('reply on a narrator line is an error', (s) => { s.lines[2].speaker = 'narrator'; }, /reply check must not be on a narrator line/);
bad('reply on the first line is an error', (s) => { s.lines[0].speaker = 'sara'; s.lines[0].check = { kind: 'reply', distractors: [ST('كيفك'), ST('بخير')] }; }, /reply check must not be on the first line/);
bad('reply distractor without heTranslit is an error', (s) => { delete s.lines[2].check.distractors[0].heTranslit; }, /missing heTranslit/);
bad('reply distractor with MSA is an error', (s) => { s.lines[2].check.distractors[0].ar = 'ماذا'; }, /MSA blocklist hit: "ماذا"/);

bad('build on a 2-word line is an error', (s) => { s.lines[5].text.ar = 'مرحبا السلام'; s.lines[5].phrases[0].ar = 'مرحبا السلام'; }, /build check needs a line of 3-8 words \(has 2\)/);
good('build on a 8-word line passes', (s) => { const ar = Array(8).fill('مرحبا').join(' '); s.lines[5].text.ar = ar; s.lines[5].phrases[0].ar = ar; }, /build check/);
bad('build on a 9-word line is an error', (s) => { const ar = Array(9).fill('مرحبا').join(' '); s.lines[5].text.ar = ar; s.lines[5].phrases[0].ar = ar; }, /build check needs a line of 3-8 words \(has 9\)/);
bad('build distractor with MSA is an error', (s) => { s.lines[5].check.distractors = ['ماذا']; }, /MSA blocklist hit: "ماذا"/);
bad('an unknown check kind is an error', (s) => { s.lines[5].check = { kind: 'speak' }; }, /Unknown story check kind/);

bad('phrases that do not rebuild text.ar are an error', (s) => { s.lines[3].phrases = [{ ar: 'كيف', he: 'x' }]; }, /phrases joined by a space/);
good('phrases that split text.ar by a space pass', (s) => { s.lines[5].phrases = [{ ar: 'مرحبا', he: 'x' }, { ar: 'السلام مرحبا', he: 'y' }]; }, /phrases/);
bad('a line with 0 phrases is an error', (s) => { s.lines[3].phrases = []; }, /story line needs 1-3 phrases \(has 0\)/);
bad('a line with 4 phrases is an error', (s) => { s.lines[5].phrases = [1, 2, 3, 4].map(() => ({ ar: 'مرحبا', he: 'x' })); s.lines[5].text.ar = 'مرحبا مرحبا مرحبا مرحبا'; }, /story line needs 1-3 phrases \(has 4\)/);
bad('a phrase without he is an error', (s) => { s.lines[3].phrases[0].he = ''; }, /phrase needs non-empty ar and he/);
check('a phrase ({ar, he}) is not reported as an ArText without heTranslit', !hasErr(okStory, /missing heTranslit/));

bad('a story line with MSA is an error', (s) => { s.lines[3].text.ar = 'ليس هنا'; s.lines[3].phrases[0].ar = 'ليس هنا'; }, /pattern hit: laysa/);
bad('a story line without heTranslit is an error', (s) => { delete s.lines[3].text.heTranslit; }, /missing heTranslit/);
bad('a story line with byGender is an error', (s) => { s.lines[3].text.byGender = { m: { ar: 'كيفك', heTranslit: 'קיפַק' } }; }, /must not have byGender/);
bad('a story without sceneHe is an error', (s) => { s.sceneHe = ''; }, /story needs a non-empty sceneHe/);
bad('a story build distractor equal to a line word after normalisation is an error', (s) => { s.lines[5].check.distractors = ['مَرحبا']; }, /tile distractor "مَرحبا" equals the answer word "مرحبا"/);

// ---------------------------------------------------------------------------------------------------------------
// WP5 validator hardening (audit T1-T6, T12, T13, T-new-1, T-new-2). Each rule: a failing fixture and a passing one.
// ---------------------------------------------------------------------------------------------------------------
{
const writeYaml = (tmp, rel, data) => fs.writeFileSync(path.join(tmp, rel), stringify(data));
const BL = 'lint/msa-blocklist.yaml';
const addBlocklist = (extra) => (edit) => edit(BL, (d) => { d.replacements.push(...(extra.replacements || [])); d.patterns.push(...(extra.patterns || [])); });
/** Put `ar` in the second option of the translate_select of l1 (the exercise the MSA tests use) after `setup`. */
const arInOption = (ar, setup = () => {}) => mutated((edit, tmp) => {
  setup(edit, tmp);
  edit(L1, (d) => { d.exercises.find((e) => e.kind === 'translate_select').options[1].ar = ar; });
});

console.log('T1: MSA blocklist folds alef variants, ى and the dagger alef');
const MSA_WORDS = { replacements: [{ msa: 'أين', colloquial: 'وين' }, { msa: 'أريد', colloquial: 'بدّي' }, { msa: 'الآن', colloquial: 'هلّق' }, { msa: 'متى', colloquial: 'إيمتى' }] };
for (const [label, ar, hit] of [
  ['bare alef for أين', 'اين', 'أين'], ['bare alef for أريد', 'اريد', 'أريد'], ['bare alef for الآن (madda)', 'الان', 'الآن'],
  ['hamza-below spelling', 'إين', 'أين'], ['final ي for ى', 'متي', 'متى'], ['dagger alef inside the word', 'مٰتى', 'متى'],
  ['tatweel and vowel marks', 'أَيـنَ', 'أين'], ['wasla alef', 'ٱريد', 'أريد'],
]) {
  const r = arInOption(ar, addBlocklist(MSA_WORDS));
  check(`${label}: "${ar}" is an MSA hit`, r.code === 1 && hasErr(r, new RegExp(`MSA blocklist hit: "${hit}"`)), JSON.stringify(r.json && r.json.errors.slice(0, 2)));
}
const foldedEntry = arInOption('أين', addBlocklist({ replacements: [{ msa: 'اين', colloquial: 'وين' }] }));
check('a blocklist entry written without hamza also catches the hamza spelling', hasErr(foldedEntry, /MSA blocklist hit: "اين"/));
const wholeWord = arInOption('اينما', addBlocklist(MSA_WORDS));
check('folding keeps whole-word matching (اينما is not أين)', wholeWord.code === 0, JSON.stringify(wholeWord.json && wholeWord.json.errors.slice(0, 2)));
const colloquial = arInOption('وين', addBlocklist(MSA_WORDS));
check('the colloquial replacement is not a hit', colloquial.code === 0);
const foldedPattern = arInOption('اكلا', addBlocklist({ patterns: [{ id: 'dual_akala', regex: '(?<![\\u0621-\\u064A])أكلا(?![\\u0621-\\u064A])' }] }));
check('a pattern written with hamza catches the bare-alef spelling', hasErr(foldedPattern, /pattern hit: dual_akala/));
const foldedPatternEscape = arInOption('اكلا', addBlocklist({ patterns: [{ id: 'dual_escape', regex: '\\u0623كلا' }] }));
check('a pattern that spells the hamza as \\u0623 is folded too', hasErr(foldedPatternEscape, /pattern hit: dual_escape/));
const KEEP_YA = { replacements: [{ msa: 'رأى', colloquial: 'شاف', foldYa: false }] };
const keepYaHit = arInOption('رأى', addBlocklist(KEEP_YA));
check('a foldYa:false entry still catches the ى spelling (رأى)', hasErr(keepYaHit, /MSA blocklist hit: "رأى"/), JSON.stringify(keepYaHit.json && keepYaHit.json.errors.slice(0, 2)));
const keepYaOpinion = arInOption('هاد رأي', addBlocklist(KEEP_YA));
check('a foldYa:false entry does not catch رأي "opinion"', !hasErr(keepYaOpinion, /MSA/), JSON.stringify(keepYaOpinion.json && keepYaOpinion.json.errors.slice(0, 2)));
const realOpinion = arInOption('كلّ واحد إلو رأي', (edit, tmp) => fs.copyFileSync(path.join(here, '..', '..', 'content', 'lint', 'msa-blocklist.yaml'), path.join(tmp, BL)));
check('the real blocklist does not flag رأي "opinion"', !hasErr(realOpinion, /MSA/), JSON.stringify(realOpinion.json && realOpinion.json.errors.slice(0, 2)));
const tanween = arInOption('شكراً', addBlocklist({ patterns: [{ id: 'tanween', regex: '[\\u064B-\\u064D]' }] }));
check('a vowel-mark pattern (tanween) still fires on the marked text', hasErr(tanween, /pattern hit: tanween/));

console.log('T2: sa_prefix_tatweel is testable; an invalid regex is an error');
const realBlocklist = (edit, tmp) => fs.copyFileSync(path.join(here, '..', '..', 'content', 'lint', 'msa-blocklist.yaml'), path.join(tmp, BL));
const tatweel = arInOption('سـيكتب', realBlocklist);
check('the real sa_prefix_tatweel pattern fires on سـيكتب', hasErr(tatweel, /pattern hit: sa_prefix_tatweel/), JSON.stringify(tatweel.json && tatweel.json.errors.slice(0, 2)));
const noTatweel = arInOption('سيارة', realBlocklist);
check('the real blocklist does not flag سيارة', !hasErr(noTatweel, /MSA/), JSON.stringify(noTatweel.json && noTatweel.json.errors.slice(0, 2)));
const brokenRegex = arInOption('مرحبا', (edit) => edit(BL, (d) => { d.patterns.push({ id: 'broken_one', regex: '([' }); }));
check('an invalid blocklist regex is an error that names the pattern id', brokenRegex.code === 1 && brokenRegex.json.errors.some((e) => e.file === BL && /broken_one/.test(e.message)), JSON.stringify(brokenRegex.json && brokenRegex.json.errors.slice(0, 2)));
const nonUnicodeRegex = arInOption('مرحبا', (edit) => edit(BL, (d) => { d.patterns.push({ id: 'legacy_escape', regex: 'a\\-b' }); }));
check('a regex valid without the u flag only is still accepted', nonUnicodeRegex.code === 0);

console.log('lexicon he: no Arabic in a gloss a review shows as the question');
const heArabic = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].he = ['שלום ({ar:مرحبا})']; }));
check('Arabic in a word/chunk he is an error', hasErr(heArabic, /contains Arabic/));
const heHebrew = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].he = ['שלום (בברכה)']; }));
check('a Hebrew-only he is not flagged', !hasErr(heHebrew, /contains Arabic/));

console.log('T3: lexicon acceptedVariants are MSA-linted');
const variantMsa = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].acceptedVariants = ['مرحبا', 'ماذا']; }));
check('MSA in acceptedVariants is an error naming the entry', variantMsa.code === 1 && hasErr(variantMsa, /MSA blocklist hit: "ماذا"/) && variantMsa.json.errors.some((e) => /acceptedVariants\[1\]/.test(e.path)), JSON.stringify(variantMsa.json && variantMsa.json.errors.slice(0, 2)));
const variantFolded = mutated((edit) => {
  edit(BL, (d) => { d.replacements.push({ msa: 'أين', colloquial: 'وين' }); });
  edit('lexicon/items.yaml', (d) => { d.items[0].acceptedVariants = ['اين']; });
});
check('acceptedVariants go through the folding too', hasErr(variantFolded, /MSA blocklist hit: "أين"/));
const variantHebrew = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].acceptedVariants = ['מרחבא']; }));
check('Hebrew letters in acceptedVariants are an error', hasErr(variantHebrew, /Hebrew letters inside Arabic text/));
const variantOk = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].acceptedVariants = ['مرحبا', 'مَرحبا']; }));
check('clean acceptedVariants pass', variantOk.code === 0);

console.log('T4: native_approved without reviewedBy is a warning');
const naWarn = (r) => r.json.warnings.filter((w) => /native_approved without reviewedBy/.test(w.message));
check('the valid fixture (native_approved, no reviewedBy) warns per item and still exits 0', v.code === 0 && naWarn(v).length === 4 && naWarn(v).some((w) => /\(w\.marhaba\)/.test(w.path)), JSON.stringify(naWarn(v).map((w) => w.path)));
const reviewed = mutated((edit) => {
  edit('lexicon/items.yaml', (d) => { d.items.forEach((it) => { it.reviewedBy = 'Dana'; }); });
  edit('lexicon/items.frames.yaml', (d) => { d.items.forEach((it) => { it.reviewedBy = 'Dana'; }); });
});
check('reviewedBy silences the warning', reviewed.code === 0 && naWarn(reviewed).length === 0);
const drafted = mutated((edit) => {
  edit('lexicon/items.yaml', (d) => { d.items.forEach((it) => { it.reviewStatus = 'draft'; }); });
  edit('lexicon/items.frames.yaml', (d) => { d.items.forEach((it) => { it.reviewStatus = 'draft'; }); });
});
check('draft items never warn', drafted.code === 0 && naWarn(drafted).length === 0);
const blankReviewer = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].reviewedBy = ''; }));
check('an empty reviewedBy still warns', naWarn(blankReviewer).some((w) => /\(w\.marhaba\)/.test(w.path)));

console.log('T5: introducedIn and lesson newItems agree');
check('the valid fixture agrees', v.code === 0 && !hasErr(v, /introducedIn/));
const introMismatch = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.salam').introducedIn = 'u01.l1'; }));
check('a lesson newItem whose introducedIn names another lesson is an error', introMismatch.code === 1 && introMismatch.json.errors.some((e) => e.file === L2 && /newItem w\.salam is introduced here \(u01\.l2\) but its introducedIn is "u01\.l1"/.test(e.message)), JSON.stringify(introMismatch.json && introMismatch.json.errors.slice(0, 3)));
check('the item whose named lesson does not list it is an error too', hasErr(introMismatch, /introducedIn "u01\.l1" but u01\.l1 does not list w\.salam/));
const unlisted = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.shu').introducedIn = 'u01.l2'; }));
check('an item naming an existing lesson that does not list it is an error', unlisted.code === 1 && hasErr(unlisted, /introducedIn "u01\.l2" but u01\.l2 does not list w\.shu in newItems/));
const nowhereWarn = (r) => r.json.warnings.filter((w) => /names no lesson that exists/.test(w.message));
check('an item that names a lesson that does not exist and is introduced nowhere warns (exit 0)', v.code === 0 && nowhereWarn(v).length === 1 && /\(w\.shu\)/.test(nowhereWarn(v)[0].path), JSON.stringify(nowhereWarn(v)));
const shuFrame = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.frames.push('w.shu'); }));
check('an item listed in a unit frames is exempt from the warning', shuFrame.code === 0 && nowhereWarn(shuFrame).length === 0);
const frameUnlisted = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.frames = []; }));
check('without the frames listing, f.bidda_speak (introducedIn a lesson that lacks it) is an error', frameUnlisted.code === 1 && hasErr(frameUnlisted, /does not list f\.bidda_speak/));
check('with it in frames, the valid fixture has no error for f.bidda_speak', !hasErr(v, /f\.bidda_speak/));

console.log('T6: course.yaml units against unit directories');
const KINDS = ['intro_card', 'grammar_tip', 'tip_card', 'listen_select', 'read_select', 'translate_select', 'tile_build', 'tile_build_he', 'type_ar', 'type_translit', 'listen_type', 'match_pairs', 'fill_gap', 'speak', 'say_he_to_ar', 'speak_respond', 'what_would_you_say', 'dialogue', 'story'];
const withCourse = (units, extra = {}) => (edit, tmp) => writeYaml(tmp, 'course.yaml', { id: 'c', titleHe: 'קורס', enabledExerciseKinds: KINDS, sections: [{ id: 1, titleHe: 'א', units }], ...extra });
const courseOk = mutated(withCourse([{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }, { id: 'u02', titleHe: 'עתיד' }]));
check('course.yaml matching the directories passes (a unit without dir is a placeholder)', courseOk.code === 0, JSON.stringify(courseOk.json && courseOk.json.errors.slice(0, 3)));
const missingDir = mutated(withCourse([{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }, { id: 'u02', titleHe: 'שני', dir: 'u02-missing' }]));
check('a listed unit whose directory is missing is an error', missingDir.code === 1 && hasErr(missingDir, /lists dir "u02-missing" but units\/u02-missing does not exist/));
const unlistedDir = mutated(withCourse([{ id: 'u02', titleHe: 'שני' }]));
check('a directory that course.yaml does not list is an error', unlistedDir.code === 1 && hasErr(unlistedDir, /unit directory "u01-test" is not listed in course\.yaml/));
const wrongId = mutated(withCourse([{ id: 'u02', titleHe: 'שני', dir: 'u01-test' }]));
check('a listed id that is not the dir id or the unit.yaml id is an error', wrongId.code === 1 && hasErr(wrongId, /does not belong to unit u02/) && hasErr(wrongId, /unit\.yaml id "u01" differs from the id "u02"/), JSON.stringify(wrongId.json && wrongId.json.errors.slice(0, 3)));
const dupId = mutated(withCourse([{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }, { id: 'u01', titleHe: 'שוב' }]));
check('a duplicate unit id is an error', dupId.code === 1 && hasErr(dupId, /duplicate unit id u01/));
const dupDir = mutated(withCourse([{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }, { id: 'u01', titleHe: 'שוב', dir: 'u01-test' }]));
check('a duplicate dir is an error', dupDir.code === 1 && hasErr(dupDir, /duplicate unit dir u01-test/));
const noCourse = mutated(() => {});
check('without course.yaml the comparison is skipped', noCourse.code === 0);

console.log('T12: Hebrew copy rules (« », slash-gender, markup) and the files they cover');
const tip = (bodyHe) => mutated((edit) => edit(L1, (d) => { d.exercises.push({ kind: 'tip_card', titleHe: 'טיפ', bodyHe }); }));
const markupErr = /Use \{ar:…\} for Arabic and \{b:…\} for emphasis/;
check('« » in Hebrew copy is an error', hasErr(tip('אומרים «שלום»'), markupErr));
check('{ar:…} markup in Hebrew copy passes', tip('אומרים {ar:مرحبا} ו{b:שלום}').code === 0);
check('an unterminated {ar: is an error', hasErr(tip('אומרים {ar:مرحبا'), markupErr));
check('an unterminated {b: is an error', hasErr(tip('אומרים {b:שלום'), markupErr));
check('an unknown tag {x:…} is an error', hasErr(tip('אומרים {x:שלום}'), markupErr));
check('a {m|f} pair passes', tip('{תוכל|תוכלי} לומר').code === 0);
const slash = tip('תוכל/י לומר');
check('slash-gender Hebrew is an error', hasErr(slash, /Slash-gender Hebrew "תוכל\/י"/));
check('ו/או ("and/or") is allowed', tip('שלום ו/או להתראות').code === 0);
check('ו/או does not hide a real slash-gender pair in the same text', hasErr(tip('שלום ו/או תוכל/י לומר'), /Slash-gender Hebrew "תוכל\/י"/));
const courseTitle = mutated(withCourse([{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }], { titleHe: 'ערבית «מדוברת»' }));
check('course.yaml titles are linted (« » in the course title)', courseTitle.json.errors.some((e) => e.file === 'course.yaml' && markupErr.test(e.message)));
const courseUnitTitle = mutated(withCourse([{ id: 'u01', titleHe: 'מוכנ/ה לדבר', dir: 'u01-test' }]));
check('course.yaml unit titles are linted (slash-gender)', courseUnitTitle.json.errors.some((e) => e.file === 'course.yaml' && /Slash-gender/.test(e.message)));
const charDesc = mutated((edit) => edit('characters.yaml', (d) => { d.characters[0].descriptionHe = 'הדמות מבקש/ת'; }));
check('characters.yaml Hebrew fields are linted (slash-gender)', charDesc.json.errors.some((e) => e.file === 'characters.yaml' && /Slash-gender/.test(e.message)));
const charName = mutated((edit) => edit('characters.yaml', (d) => { d.characters[0].nameHe = '{דניאל|דניאלה}'; }));
check('characters.yaml accepts {m|f} markup', charName.code === 0);

console.log('T13: the exercise-kind lists agree (validator, Zod schema, course.yaml)');
{
  const { EXERCISE_KINDS } = await import('./index.mjs');
  const schemaSrc = fs.readFileSync(path.join(here, '..', '..', 'packages', 'content-schema', 'src', 'schema.ts'), 'utf-8');
  const zodKinds = [...schemaSrc.matchAll(/\bex\("([a-z_]+)"/g)].map((m) => m[1]);
  const course = parse(fs.readFileSync(path.join(here, '..', '..', 'content', 'course.yaml'), 'utf-8'));
  const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
  check('the Zod schema defines exercise kinds (the parse found them)', zodKinds.length >= 15, String(zodKinds.length));
  check('validator EXERCISE_KINDS equals the Zod exercise kinds', same(EXERCISE_KINDS, zodKinds), `validator ${JSON.stringify(EXERCISE_KINDS.filter((k) => !zodKinds.includes(k)))} / zod only ${JSON.stringify(zodKinds.filter((k) => !EXERCISE_KINDS.includes(k)))}`);
  check('course.yaml enabledExerciseKinds equals the Zod exercise kinds', same(course.enabledExerciseKinds, zodKinds), JSON.stringify(zodKinds.filter((k) => !course.enabledExerciseKinds.includes(k))));
  check('the test fixture kind list above equals the validator list', same(KINDS, EXERCISE_KINDS));
}

console.log('ADR 0031 §4: audio: none only on a tile_build answer or a say_he_to_ar target');
const noAudioErr = (r) => r.json.errors.filter((e) => /audio: none is only for|can only be "none"/.test(e.message));
const firstOf = (d, kind) => d.exercises.find((e) => e.kind === kind);
check('audio: none on a tile_build answer passes', noAudioErr(mutated((edit) => edit(L1, (d) => { firstOf(d, 'tile_build').answer.audio = 'none'; }))).length === 0);
check('audio: none on a prompt is an error', noAudioErr(mutated((edit) => edit(L1, (d) => { const e = d.exercises.find((x) => isPlainText(x.prompt)); e.prompt.audio = 'none'; }))).length === 1);
check('audio: none on a tile_build alsoAccept is an error', noAudioErr(mutated((edit) => edit(L1, (d) => { const e = firstOf(d, 'tile_build'); e.alsoAccept = [{ ...e.answer, audio: 'none' }]; }))).length === 1);
check('another audio value on a text is an error', noAudioErr(mutated((edit) => edit(L1, (d) => { firstOf(d, 'tile_build').answer.audio = 'later'; }))).length === 1);
check('audio: none on a lexicon item text is an error', noAudioErr(mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].text.audio = 'none'; }))).length === 1);
check('a listen_type audio text is not taken for the mark', noAudioErr(mutated(() => {})).length === 0);
console.log('T-new-1: a tile distractor that normalises to an answer word');
const tileMut = (fix) => mutated((edit) => edit(L1, (d) => { fix(d.exercises.find((e) => e.kind === 'tile_build')); }));
const tileSame = tileMut((ex) => { ex.distractors = ['و', 'مَرحبا']; });
check('tile_build distractor equal to the answer after folding marks is an error', tileSame.code === 1 && hasErr(tileSame, /tile distractor "مَرحبا" equals the answer word "مرحبا"/) && tileSame.json.errors.some((e) => /distractors\[1\]/.test(e.path)), JSON.stringify(tileSame.json && tileSame.json.errors.slice(0, 2)));
const tileAlef = tileMut((ex) => { ex.answer = { ar: 'أنا هون', heTranslit: 'אַנַא הוֹן' }; ex.distractors = ['انا']; });
check('tile_build distractor with the other alef spelling is an error', hasErr(tileAlef, /tile distractor "انا" equals the answer word "أنا"/));
const tileEnd = tileMut((ex) => { ex.answer = { ar: 'شاطرة', heTranslit: 'שַאטְרַה' }; ex.distractors = ['شاطره']; });
check('tile_build distractor with ة/ه folded is an error', hasErr(tileEnd, /tile distractor "شاطره"/));
const tileAlso = tileMut((ex) => { ex.alsoAccept = [{ ar: 'سلام', heTranslit: 'סלאם' }]; ex.distractors = ['سلام']; });
check('a distractor equal to a word of an alsoAccept answer is an error', hasErr(tileAlso, /tile distractor "سلام"/));
const tilePunct = tileMut((ex) => { ex.answer = { ar: 'شو؟ مرحبا', heTranslit: 'שוּ? מַרְחַבַּא' }; ex.distractors = ['شو']; });
check('punctuation is ignored when comparing (شو vs شو؟)', hasErr(tilePunct, /tile distractor "شو"/));
const tileOk = tileMut((ex) => { ex.answer = { ar: 'أنا هون', heTranslit: 'אַנַא הוֹן' }; ex.distractors = ['هناك', 'و']; });
check('tile_build with different distractors passes', tileOk.code === 0, JSON.stringify(tileOk.json && tileOk.json.errors.slice(0, 2)));
const heMut = (fix) => mutated((edit) => edit(L2, (d) => { fix(d.exercises.find((e) => e.kind === 'tile_build_he')); }));
const heSame = heMut((ex) => { ex.answerHe = 'שלום עליכם'; ex.distractorsHe = ['שָׁלוֹם', 'שלומך']; });
check('tile_build_he distractor equal to an answer word after niqqud is an error', heSame.code === 1 && hasErr(heSame, /tile distractor "שָׁלוֹם" equals the answer word "שלום"/) && heSame.json.errors.some((e) => /distractorsHe\[0\]/.test(e.path)), JSON.stringify(heSame.json && heSame.json.errors.slice(0, 2)));
const hePunct = heMut((ex) => { ex.answerHe = 'מה נשמע?'; ex.distractorsHe = ['נשמע!']; });
check('tile_build_he punctuation is ignored', hasErr(hePunct, /tile distractor "נשמע!"/));
const heOk = heMut((ex) => { ex.answerHe = 'שלום עליכם'; ex.distractorsHe = ['שלומך']; });
check('tile_build_he with different distractors passes', heOk.code === 0);
const dlgTile = mutated((edit) => edit(L2, (d) => {
  const dlg = d.exercises.find((e) => e.kind === 'dialogue');
  const line = dlg.lines.find((l) => l.speaker !== 'user' && l.text) || dlg.lines[0];
  line.userTask = 'tile_build'; line.distractors = [line.text.ar.split(/\s+/)[0]];
}));
check('a dialogue tile_build distractor equal to a line word is an error', hasErr(dlgTile, /tile distractor/));

console.log('T-new-2: typing exercises must be answerable in transliteration mode');
const NOT_ANSWERABLE = /cannot be answered in transliteration mode/;
const typeMut = (fix) => mutated((edit) => edit(L1, (d) => { fix(d.exercises.find((e) => e.kind === 'type_ar'), d); }));
const taNo = typeMut((ex) => { ex.answers = ['شلونك']; });
check('type_ar with no answersTranslit and an answer outside the lexicon is an error', taNo.code === 1 && hasErr(taNo, NOT_ANSWERABLE) && taNo.json.errors.some((e) => /^exercises\[\d+\]$/.test(e.path)), JSON.stringify(taNo.json && taNo.json.errors.slice(0, 2)));
const taYes = typeMut((ex) => { ex.answers = ['شلونك']; ex.answersTranslit = ['שְלוֹנְכּ']; });
check('the same exercise with answersTranslit passes', taYes.code === 0, JSON.stringify(taYes.json && taYes.json.errors.slice(0, 2)));
const taEmpty = typeMut((ex) => { ex.answers = ['شلونك']; ex.answersTranslit = []; });
check('an empty answersTranslit does not count', hasErr(taEmpty, NOT_ANSWERABLE));
const taLex = typeMut((ex) => { ex.answers = ['مَرحبا']; });
check('an answer equal to a lexicon item (marks folded) is answerable from its heTranslit', taLex.code === 0);
const taGender = typeMut((ex) => { ex.answers = ['السلام']; ex.answersByGender = { m: ['السلام'], f: ['شلونك'] }; });
check('answersByGender: the answer for one gender can break it (names that learner)', hasErr(taGender, /\(f learner\)/));
const taGenderOk = typeMut((ex) => { ex.answers = ['السلام']; ex.answersByGender = { m: ['السلام'], f: ['مرحبا'] }; });
check('answersByGender with lexicon answers for both genders passes', taGenderOk.code === 0);
const ltMut = (fix) => mutated((edit) => edit(L1, (d) => { fix(d.exercises.find((e) => e.kind === 'listen_type')); }));
const ltNo = ltMut((ex) => { ex.audio = { ar: 'شلونك', heTranslit: '' }; ex.answers = ['شلونك']; });
check('listen_type with no translit anywhere is an error', hasErr(ltNo, NOT_ANSWERABLE));
const ltAudio = ltMut((ex) => { ex.audio = { ar: 'شلونك', heTranslit: 'שְלוֹנְכּ' }; ex.answers = ['شلونك']; ex.meaningHe = 'מה שלומך?'; });
check('listen_type is answerable from the audio heTranslit', ltAudio.code === 0, JSON.stringify(ltAudio.json && ltAudio.json.errors.slice(0, 2)));
const NO_MEANING = /listen_type whose audio is a text needs a non-empty meaningHe/;
check('a listen_type with a text audio and no meaningHe is an error', hasErr(ltMut((ex) => { ex.audio = { ar: 'شلونك', heTranslit: 'שְלוֹנְכּ' }; ex.answers = ['شلونك']; }), NO_MEANING));
check('...an item audio needs none (the item has its meaning)', !hasErr(ltMut((ex) => { ex.audio = 'w.marhaba'; delete ex.meaningHe; }), NO_MEANING));
const ltItem = ltMut((ex) => { ex.audio = 'w.marhaba'; ex.answers = ['شلونك']; });
check('listen_type naming a lexicon item is answerable from its heTranslit', ltItem.code === 0);
const ltExplicit = ltMut((ex) => { ex.audio = { ar: 'شلونك', heTranslit: '' }; ex.answers = ['شلونك']; ex.answersTranslit = ['שְלוֹנְכּ']; });
check('listen_type with answersTranslit passes', !hasErr(ltExplicit, NOT_ANSWERABLE));
check('type_translit is never flagged', !hasErr(v, NOT_ANSWERABLE));



}

console.log('ADR 0017: say_he_to_ar');
const MARHABA = { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' };
const SALAM = { ar: 'السلام', heTranslit: 'אלסלאמ' };
const sayEx = (extra = {}) => ({ kind: 'say_he_to_ar', promptHe: 'שלום', target: MARHABA, ...extra });
/** Replace exercise `at` of lesson `file` with a say_he_to_ar. */
const sayAt = (file, at, extra, options) => mutated((edit) => edit(file, (d) => { d.exercises[at] = sayEx(extra); }), options);
const writeY = (tmp, rel, data) => fs.writeFileSync(path.join(tmp, rel), stringify(data));
const SAY_TAUGHT = /say_he_to_ar recalls/;
check('a say_he_to_ar on an item of an earlier lesson passes', sayAt(L2, 5, {}).code === 0, JSON.stringify(sayAt(L2, 5, {}).json.errors));
check('the valid fixture still passes with the kind in the lists', v.code === 0);
check('say_he_to_ar target is an error when its intro_card is only 2 exercises behind (l2: intro at 0, say at 2)', hasErr(sayAt(L2, 2, { target: SALAM }), SAY_TAUGHT));
check('... also at 1 exercise behind', hasErr(sayAt(L2, 1, { target: SALAM }), SAY_TAUGHT));
check('... but at 3 exercises behind it is taught', !hasErr(sayAt(L2, 3, { target: SALAM }), SAY_TAUGHT), JSON.stringify(sayAt(L2, 3, { target: SALAM }).json.errors));
check('... and later still', sayAt(L2, 6, { target: SALAM }).code === 0);
check('the same rule in l1 (intro_card of w.marhaba at 1): say at 3 is an error, at 4 passes', hasErr(sayAt(L1, 3, {}), SAY_TAUGHT) && sayAt(L1, 4, {}).code === 0);
check('a target that is in no lexicon item is an error (not composed of known stems)', hasErr(sayAt(L2, 6, { target: { ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' } }), SAY_TAUGHT));
check('the error names the word that is not taught', hasErr(sayAt(L2, 6, { target: { ar: 'مرحبا زرقطيس', heTranslit: 'מַרְחַבַּא זַרַקְטִיס' } }), /\(زرقطيس\)/));
check('an alsoAccept is held to the same rule', hasErr(sayAt(L2, 6, { alsoAccept: [{ ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' }] }), SAY_TAUGHT));
check('a taught alsoAccept passes', sayAt(L2, 6, { alsoAccept: [SALAM] }).code === 0);
check('a gender form of the target is held to the rule too', hasErr(sayAt(L2, 6, { target: { ...MARHABA, byGender: { f: { ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' } } }, promptHe: '{תגיד|תגידי} שלום' }), SAY_TAUGHT));
check('promptHe starting with "אמרו" is an error', hasErr(sayAt(L2, 6, { promptHe: 'אמרו: שלום' }), /must not start with/));
check('promptHe starting with "שאלו" is an error', hasErr(sayAt(L2, 6, { promptHe: 'שאלו: מה שלומך' }), /must not start with/));
check('promptHe that merely contains the word later is fine', sayAt(L2, 6, { promptHe: 'איך אמרו שלום' }).code === 0);
check('an empty promptHe is an error', hasErr(sayAt(L2, 6, { promptHe: '  ' }), /non-empty promptHe/));
check('a missing promptHe is an error', hasErr(mutated((edit) => edit(L2, (d) => { const e = sayEx(); delete e.promptHe; d.exercises[6] = e; })), /non-empty promptHe/));
check('a missing target is an error', hasErr(mutated((edit) => edit(L2, (d) => { const e = sayEx(); delete e.target; d.exercises[6] = e; })), /needs a target/));
check('a target without heTranslit is an error', hasErr(sayAt(L2, 6, { target: { ar: 'مرحبا' } }), /missing heTranslit/));
check('an alsoAccept without heTranslit is an error', hasErr(sayAt(L2, 6, { alsoAccept: [{ ar: 'السلام' }] }), /missing heTranslit/));
check('MSA in the target is an error', hasErr(sayAt(L2, 6, { target: { ar: 'ماذا', heTranslit: 'מַאדַא' } }), /MSA blocklist hit: "ماذا"/));
check('MSA in an alsoAccept is an error', hasErr(sayAt(L2, 6, { alsoAccept: [{ ar: 'ماذا', heTranslit: 'מַאדַא' }] }), /MSA blocklist hit: "ماذا"/));
const genderedTarget = { ...MARHABA, byGender: { m: MARHABA, f: MARHABA } };
const genderWarn = (r) => r.json.warnings.filter((w) => /byGender but promptHe has no \{m\|f\} markup/.test(w.message));
check('a byGender target without {m|f} in promptHe warns (exit 0)', genderWarn(sayAt(L2, 6, { target: genderedTarget })).length === 1 && sayAt(L2, 6, { target: genderedTarget }).code === 0);
check('a byGender target with {m|f} in promptHe does not warn', genderWarn(sayAt(L2, 6, { target: genderedTarget, promptHe: '{תגיד|תגידי} שלום' })).length === 0);
check('a plain target does not warn about gender', genderWarn(sayAt(L2, 6, {})).length === 0);
const storyWithSay = storyLesson((s, d) => { d.exercises.push(sayEx()); });
check('say_he_to_ar in a story lesson is an error', hasErr(storyWithSay, /say_he_to_ar is not allowed in a story lesson/), JSON.stringify(storyWithSay.json.errors));
const noSayEnabled = mutated((edit, tmp) => {
  edit(L2, (d) => { d.exercises[6] = sayEx(); });
  writeY(tmp, 'course.yaml', { id: 'c', titleHe: 'קורס', enabledExerciseKinds: ALL_KINDS.filter((k) => k !== 'say_he_to_ar'), sections: [{ id: 1, titleHe: 'א', units: [{ id: 'u01', titleHe: 'שלום', dir: 'u01-test' }] }] });
});
check('say_he_to_ar is an error when course.yaml does not enable it', hasErr(noSayEnabled, /Exercise kind "say_he_to_ar" is not enabled/));
// Production ratio: it counts like speak.
const ratioLesson = (reads, says) => mutated((edit) => edit(L2, (d) => {
  const read = { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 };
  d.exercises = [d.exercises[0], ...Array(reads).fill(read), ...Array(says).fill(sayEx())];
}));
check('say_he_to_ar counts as a production exercise (6 of 11 passes)', !hasErr(ratioLesson(5, 6), /Production exercises/), JSON.stringify(ratioLesson(5, 6).json.errors));
check('... and 4 of 11 does not', hasErr(ratioLesson(7, 4), /Production exercises are 4\/11/));
// Section 0 (docs/07 U00) is listening only: no production ratio, no say_he_to_ar coverage, and it may use character voices.
const section0 = mutated((edit) => {
  edit('units/u01-test/unit.yaml', (d) => { d.section = 0; d.characterVoices = true; });
  edit(L2, (d) => {
    const read = { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 };
    d.exercises = [d.exercises[0], ...Array(11).fill(read)];
  });
});
check('a Section 0 lesson needs no production or say_he_to_ar, and may set characterVoices', !hasErr(section0, /Production exercises|say_he_to_ar \(ADR 0017|characterVoices is only/), JSON.stringify(section0.json.errors));
// ADR 0025 §8: a reading unit (Section 0, readingDrill) keeps the production ratio, needs no say_he_to_ar coverage, and
// uses only the letters it or an earlier reading unit declares.
const readingUnit = (unitEdit, reads = 11) => mutated((edit) => {
  edit('units/u01-test/unit.yaml', (d) => { d.section = 0; d.readingDrill = true; d.newLetters = ['ا', 'ل', 'س', 'م', 'ر', 'ح', 'ب', 'ك', 'ي', 'ف', 'و', 'د', 'ع']; unitEdit?.(d); });
  edit(L2, (d) => {
    const read = { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 };
    d.exercises = [d.exercises[0], ...Array(reads).fill(read)];
  });
});
const reading = readingUnit();
check('a reading unit keeps the production ratio', hasErr(reading, /Production exercises/));
check('... but needs no say_he_to_ar coverage', !hasErr(reading, /say_he_to_ar \(ADR 0017/));
check('a reading unit using only declared letters has no letter error', !hasErr(reading, /letters not taught yet/), JSON.stringify(reading.json.errors.filter((e) => /letters/.test(e.message))));
const missingLetter = readingUnit((d) => { d.newLetters = ['ا', 'ل', 'م', 'ر', 'ح', 'ب', 'ك', 'ي', 'ف', 'و', 'د', 'ع']; });
check('a letter no reading unit declared yet is an error', hasErr(missingLetter, /letters not taught yet \(س\)/));
const cardFirst = mutated((edit) => {
  edit('units/u01-test/unit.yaml', (d) => { d.section = 0; d.readingDrill = true; d.newLetters = ['ا', 'ل', 'س', 'م', 'ر', 'ح', 'ب', 'ك', 'ي', 'ف', 'و', 'د', 'ع']; });
  edit(L2, (d) => {
    const read = { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 };
    const card = { kind: 'tip_card', titleHe: '{ar:س} היא ס', bodyHe: 'גוף' };
    d.exercises = [d.exercises[0], read, card, ...Array(10).fill(read)];
  });
});
check('a letter asked before its card is an error, and known after it', cardFirst.json.errors.filter((e) => e.file === L2 && /letters not taught yet \(س\)/.test(e.message)).length === 1, JSON.stringify(cardFirst.json.errors.filter((e) => /letters/.test(e.message))));
const speaking = mutated((edit) => {
  edit('units/u01-test/unit.yaml', (d) => { d.section = 0; d.readingDrill = true; d.newLetters = ['ا', 'ل', 'س', 'م', 'ر', 'ح', 'ب', 'ك', 'ي', 'ف', 'و', 'د', 'ع']; });
  edit(L2, (d) => { d.exercises = [d.exercises[0], { kind: 'speak', target: SALAM, promptHe: 'קראו בקול: שלום' }, ...Array(11).fill({ kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 })]; });
});
check('a reading unit has only reading exercises (no speak)', hasErr(speaking, /speak is not a reading exercise/));
check('... and no listening warning', !speaking.json.warnings.some((w) => w.file === L2 && /no listening exercise/.test(w.message)));
check('a reading unit without newLetters is an error', hasErr(readingUnit((d) => { delete d.newLetters; }), /lists the letters it teaches in newLetters/));
check('newLetters must be letters the track teaches', hasErr(readingUnit((d) => { d.newLetters.push('ab'); }), /not a letter the reading track teaches/));
check('readingDrill outside Section 0 is an error', hasErr(readingUnit((d) => { d.section = 1; }), /readingDrill is only for the reading units/));
check('newLetters without readingDrill is an error', hasErr(readingUnit((d) => { d.readingDrill = false; }), /newLetters is only for a reading unit/));
// ADR 0026: deep.yaml chapters.
const deepUnit = (chapterEdit) => mutated((edit, tmp) => {
  const l1 = parse(fs.readFileSync(path.join(tmp, L1), 'utf-8'));
  const graded = l1.exercises.filter((e) => ['listen_select', 'read_select', 'translate_select', 'tile_build'].includes(e.kind));
  const chapter = {
    id: 'u01.d1', covers: 'u01.l1', titleHe: 'פרק', minutes: 8,
    steps: [
      { kind: 'scene', bodyHe: 'סצנה' },
      { kind: 'predict', promptHe: 'מה?', optionsHe: ['א', 'ב'], answer: 0, revealHe: 'כי' },
      { kind: 'insight', move: 'why', titleHe: 'למה', bodyHe: 'הסבר' },
      { kind: 'exercise', exercise: l1.exercises.find((e) => e.kind === 'intro_card') },
    ],
    check: graded.slice(0, 3),
  };
  chapterEdit?.(chapter);
  fs.writeFileSync(path.join(tmp, 'units/u01-test/deep.yaml'), stringify({ chapters: [chapter] }));
});
const deepOk = deepUnit();
check('a valid deep chapter adds no error', deepOk.code === 0, JSON.stringify(deepOk.json && deepOk.json.errors.slice(0, 3)));
check('deep: covers must be a lesson of the unit', hasErr(deepUnit((c) => { c.covers = 'u01.l9'; }), /covers must be a lesson of this unit/));
check('deep: every new item of the covered lesson needs its intro card', hasErr(deepUnit((c) => { c.steps.pop(); }), /No intro_card for w\.marhaba/));
check('deep: a check needs 3 graded exercises', hasErr(deepUnit((c) => { c.check = c.check.slice(0, 2); }), /check needs at least 3/));
check('deep: a card is no check exercise', hasErr(deepUnit((c) => { c.check.push({ kind: 'tip_card', titleHe: 'x', bodyHe: 'y' }); }), /tip_card is not a graded check exercise/));
check('deep: an unknown insight move is an error', hasErr(deepUnit((c) => { c.steps[2].move = 'joke'; }), /move must be one of/));
check('deep: a chapter id is <unit>.d<n>', hasErr(deepUnit((c) => { c.id = 'u01.x'; }), /Chapter id must be "u01.d<n>"/));
// Coverage (ADR 0017 §5, ADR 0019 §1): an error, on by default; the valid fixture's l2 has one say_he_to_ar.
const coverage = (r) => r.json.errors.filter((w) => /say_he_to_ar \(ADR 0017/.test(w.message));
const dropSay = (d) => { d.exercises = d.exercises.filter((e) => e.kind !== 'say_he_to_ar'); };
check('the valid fixture passes coverage (its l2 has one say_he_to_ar)', coverage(v).length === 0 && v.code === 0, JSON.stringify(v.json && v.json.errors.slice(0, 3)));
const noSay = mutated((edit) => edit(L2, dropSay));
check('l2 with no say_he_to_ar is an error (exit 1); l1 is exempt', noSay.code === 1 && coverage(noSay).length === 1 && coverage(noSay)[0].file === L2 && /has 0 say_he_to_ar .* at least 1 from l2/.test(coverage(noSay)[0].message), JSON.stringify(coverage(noSay)));
check('coverage can be turned off for a test', coverage(mutated((edit) => edit(L2, dropSay), { sayHeToArCoverage: false })).length === 0);
const l3 = (says) => mutated((edit, tmp) => {
  edit('units/u01-test/unit.yaml', (d) => { d.lessons.push('l3'); });
  const lesson = {
    id: 'u01.l3', type: 'frame', newItems: [], reviewItems: ['w.salam'],
    exercises: Array.from({ length: 12 }, (_, i) => (i < says ? sayEx() : { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 })),
  };
  writeY(tmp, 'units/u01-test/l3.yaml', lesson);
});
check('l3 needs two: one is an error, two pass', coverage(l3(1)).some((w) => /l3\.yaml/.test(w.file) && /at least 2 from l3/.test(w.message)) && !coverage(l3(2)).some((w) => /l3\.yaml/.test(w.file)), JSON.stringify(coverage(l3(1))));
check('a story lesson is exempt from coverage', coverage(mutated((edit) => edit(L2, (d) => { d.type = 'story'; dropSay(d); }))).every((w) => w.file !== L2));

console.log('ADR 0021: dialogue say lines');
const DLG_AT = 9; // the dialogue of the fixture's l2
const sayLine = (extra = {}) => ({ speaker: 'user', text: MARHABA, userTask: 'say', hintHe: 'שלום!', ...extra });
/** Replace the learner speak line of l2's dialogue (line 1) with a say line; `at` moves the dialogue in the lesson. */
const sayLineAt = (extra, at = DLG_AT, fix = () => {}) => mutated((edit) => edit(L2, (d) => {
  const dlg = d.exercises[DLG_AT];
  dlg.lines[1] = sayLine(extra);
  fix(dlg);
  if (at !== DLG_AT) { d.exercises.splice(DLG_AT, 1); d.exercises.splice(at, 0, dlg); }
}));
const LINE_TAUGHT = /a dialogue "say" line recalls/;
const okLine = sayLineAt({});
check('a say line on an item of an earlier lesson passes', okLine.code === 0, JSON.stringify(okLine.json.errors));
check('a missing hintHe is an error', hasErr(sayLineAt({ hintHe: undefined }), /a "say" line needs a non-empty hintHe/));
check('an empty hintHe is an error', hasErr(sayLineAt({ hintHe: ' ' }), /a "say" line needs a non-empty hintHe/));
for (const word of ['אמרו', 'שאלו', 'ענו', 'תגידו']) check(`hintHe starting with "${word}" is an error`, hasErr(sayLineAt({ hintHe: `${word}: שלום` }), /must not start with/));
check('hintHe that only contains such a word later passes', sayLineAt({ hintHe: 'מה ענו לך?' }).code === 0);
// Ben, 2026-11-28: every learner turn's hintHe is its meaning in direct speech (a warning), except an open checkpoint turn.
const hintWarn = (r) => r.json.warnings.some((w) => /not an instruction/.test(w.message));
const speakHint = (hintHe) => mutated((edit) => edit(L2, (d) => { d.exercises[DLG_AT].lines[1].hintHe = hintHe; }));
check('a speak line hint in direct speech has no instruction warning', !hintWarn(speakHint('שלום!')));
check('a speak line hint "אמרו לו שלום" warns', hintWarn(speakHint('אמרו לו שלום')));
check('a speak line hint "{שאל|שאלי} מה שלומו" warns', hintWarn(speakHint('{שאל|שאלי} מה שלומו')));
check('a {m|f} pair that is not an instruction does not warn', !hintWarn(speakHint('אני {לומד|לומדת} ערבית')));
check('a say line hint "{אמור|אמרי}: שלום" warns', hintWarn(sayLineAt({ hintHe: '{אמור|אמרי}: שלום' })));
check('a word that is not taught is an error', hasErr(sayLineAt({ text: { ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' } }), LINE_TAUGHT));
check('an item of this lesson whose intro_card is 2 exercises behind is an error', hasErr(sayLineAt({ text: SALAM }, 2), LINE_TAUGHT));
check('... at 3 exercises behind it is taught', !hasErr(sayLineAt({ text: SALAM }, 3), LINE_TAUGHT), JSON.stringify(sayLineAt({ text: SALAM }, 3).json.errors));
check('an alsoAccept is held to the same rule', hasErr(sayLineAt({ alsoAccept: [{ ar: 'زرقطيس', heTranslit: 'זַרַקְטִיס' }] }), LINE_TAUGHT));
check('a taught alsoAccept passes', sayLineAt({ alsoAccept: [SALAM] }).code === 0);
check('an alsoAccept without heTranslit is an error', hasErr(sayLineAt({ alsoAccept: [{ ar: 'السلام' }] }), /missing heTranslit/));
check('MSA in an alsoAccept is an error', hasErr(sayLineAt({ alsoAccept: [{ ar: 'ماذا', heTranslit: 'מַאדַא' }] }), /MSA blocklist hit: "ماذا"/));
check('alsoAccept on a speak line passes (other answers to its hint)', mutated((edit) => edit(L2, (d) => { d.exercises[DLG_AT].lines[1].alsoAccept = [SALAM]; })).code === 0);
check('alsoAccept on a speak line must be ArText', hasErr(mutated((edit) => edit(L2, (d) => { d.exercises[DLG_AT].lines[1].alsoAccept = ['السلام']; })), /alsoAccept entries must be ArText/));
check('alsoAccept on a select line is an error', hasErr(mutated((edit) => edit(L2, (d) => {
  Object.assign(d.exercises[DLG_AT].lines[1], { userTask: 'select', options: [d.exercises[DLG_AT].lines[1].text, SALAM], answer: 0, alsoAccept: [SALAM] });
})), /alsoAccept is only for a userTask "say", "speak" or "tile_build" line/));
const tileLine = (alsoAccept) => mutated((edit) => edit(L2, (d) => {
  Object.assign(d.exercises[DLG_AT].lines[1], { speaker: 'user', userTask: 'tile_build', text: { ar: 'السلام عليكم', heTranslit: 'אסלאמ עליכם' }, alsoAccept });
}));
const tileAltErr = (r) => r.json.errors.filter((e) => /must reorder the line's own words/.test(e.message));
check('a tile_build line may accept another order of its own words', tileAltErr(tileLine([{ ar: 'عليكم السلام', heTranslit: 'עליכם אסלאמ' }])).length === 0);
check('a tile_build line alsoAccept with another word is an error', tileAltErr(tileLine([{ ar: 'عليكم مرحبا', heTranslit: 'עליכם מרחבא' }])).length === 1);
check('a say task on a character line is an error', hasErr(sayLineAt({ speaker: 'sara' }), /only for a learner line/));
const lineGenderWarn = (r) => r.json.warnings.filter((w) => /line has byGender but hintHe has no \{m\|f\} markup/.test(w.message));
check('byGender text without {m|f} in hintHe warns (exit 0)', lineGenderWarn(sayLineAt({ text: genderedTarget })).length === 1 && sayLineAt({ text: genderedTarget }).code === 0);
check('byGender text with {m|f} in hintHe does not warn', lineGenderWarn(sayLineAt({ text: genderedTarget, hintHe: '{תגיד|תגידי} שלום' })).length === 0);
const cpSay = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => {
  d.checkpoint = { promptHe: 'שיחה', rubricHe: ['א'], turns: [{ speaker: 'sara', text: SALAM }, sayLine()] };
}));
check('a say line in a checkpoint is an error', hasErr(cpSay, /not allowed in a checkpoint/), JSON.stringify(cpSay.json.errors));
const lineCoverage = (r) => r.json.warnings.filter((w) => /ADR 0021 §4/.test(w.message));
const l3dlg = (userTask, extra = {}) => mutated((edit, tmp) => {
  edit('units/u01-test/unit.yaml', (d) => { d.lessons.push('l3'); });
  const exercises = Array.from({ length: 11 }, (_, i) => (i < 2 ? sayEx() : { kind: 'read_select', prompt: SALAM, options: ['a', 'b'], answer: 0 }));
  exercises.push({ kind: 'dialogue', lines: [{ speaker: 'sara', text: SALAM }, { speaker: 'user', text: MARHABA, userTask, ...extra }] });
  writeY(tmp, 'units/u01-test/l3.yaml', { id: 'u01.l3', type: 'frame', newItems: [], reviewItems: ['w.salam'], exercises });
});
check('coverage: an l3 dialogue speak line made of earlier items and no say line warns', lineCoverage(l3dlg('speak')).length === 1 && lineCoverage(l3dlg('speak'))[0].file.endsWith('l3.yaml'), JSON.stringify(lineCoverage(l3dlg('speak'))));
check('coverage: the same lesson with a say line does not warn', lineCoverage(l3dlg('say', { hintHe: 'שלום!' })).length === 0 && !hasErr(l3dlg('say', { hintHe: 'שלום!' }), /"say"/), JSON.stringify(l3dlg('say', { hintHe: 'שלום!' }).json.errors));
check('coverage: l2 never warns', lineCoverage(v).length === 0);

console.log('ADR 0018 §4: remedyFor on tip_card / grammar_tip');
const remedy = (remedyFor, kind = 'tip_card') => mutated((edit) => edit(L1, (d) => { d.exercises.push({ kind, titleHe: 'טיפ', bodyHe: 'גוף', remedyFor }); }));
const okRemedy = remedy({ items: ['w.salam'], mistakes: ['gender', 'order'] });
check('a valid remedyFor (items + mistakes) passes', okRemedy.code === 0, JSON.stringify(okRemedy.json.errors));
check('remedyFor with items only passes', remedy({ items: ['w.salam'] }).code === 0);
check('remedyFor with mistakes only passes', remedy({ mistakes: ['msa'] }).code === 0);
check('an unknown item id in remedyFor is an error', hasErr(remedy({ items: ['w.nope'] }), /remedyFor references unknown item: w.nope/));
check('a bad mistake type is an error', hasErr(remedy({ mistakes: ['tense'] }), /remedyFor mistake "tense" must be one of/));
check('an empty remedyFor is an error', hasErr(remedy({}), /remedyFor needs a non-empty/));
check('remedyFor with empty lists is an error', hasErr(remedy({ items: [], mistakes: [] }), /remedyFor needs a non-empty/));
check('an unknown key in remedyFor is an error', hasErr(remedy({ items: ['w.salam'], other: 1 }), /unknown key "other"/));
check('duplicate items are an error', hasErr(remedy({ items: ['w.salam', 'w.salam'] }), /lists "w.salam" twice/));
check('duplicate mistakes are an error', hasErr(remedy({ mistakes: ['gender', 'gender'] }), /lists "gender" twice/));
check('remedyFor must be an object', hasErr(remedy('gender'), /remedyFor must be an object/));
check('remedyFor on another kind is an error', hasErr(mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'translate_select').remedyFor = { items: ['w.salam'] }; })), /remedyFor is only allowed on tip_card and grammar_tip/));
const gtRemedy = (remedyFor) => mutated((edit) => edit(L1, (d) => { d.exercises.push({ kind: 'grammar_tip', remedyFor }); }));
const okGt = gtRemedy({ items: ['w.salam'] });
check('grammar_tip accepts a valid remedyFor', okGt.code === 0, JSON.stringify(okGt.json.errors));
check('grammar_tip with an unknown remedyFor item is an error', hasErr(gtRemedy({ items: ['w.nope'] }), /remedyFor references unknown item/));

console.log('ADR 0022: level vocabulary standard');
const LEVELS = { A1: ['u09', 'u16'], A2: ['u17', 'u24'] };
const levelVocab = (words, unitId) => mutated((edit, tmp) => {
  if (unitId) edit('units/u01-test/unit.yaml', (d) => { d.id = unitId; });
  if (words) {
    fs.mkdirSync(path.join(tmp, 'reference'));
    writeY(tmp, 'reference/level-vocab.yaml', { levels: LEVELS, words });
  }
});
const lvErrors = (r) => r.json.errors.filter((e) => e.file === 'reference/level-vocab.yaml');
check('no list and no unit from u09 on: nothing to check', lvErrors(levelVocab(null)).length === 0);
check('no list once a unit from u09 on exists is an error', hasErr(levelVocab(null, 'u17'), /level vocabulary standard \(ADR 0022\)/));
const lvOk = levelVocab([
  { level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'] },
  { level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u33', late: true, belongs: 'u07' },
  { level: 'A2', ar: 'جامعة', he: 'אוניברסיטה', plan: 'u20' },
]);
check('taught, planned and planned-late words pass', lvErrors(lvOk).length === 0, JSON.stringify(lvErrors(lvOk)));
check('the late words of a level are counted in one warning', lvOk.json.warnings.some((w) => /1 of 2 A1 core words reach learners after u16 \(0 taught late, 1 planned late\)/.test(w.message)));
check('a word planned for a unit that exists is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u01' }]), /planned for u01, which exists/));
check('a word planned after its level without late: true is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u33' }]), /u33 is after u16.*late: true/));
check('late: true within the level is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u12', late: true }]), /late: true but u12 is within A1/));
check('an unknown lexicon item is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', items: ['w.nope'] }]), /unknown lexicon item w\.nope/));
check('items and plan together are an error', hasErr(levelVocab([{ level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.salam'], plan: 'u33', late: true }]), /exactly one of items/));
check('an unknown level is an error', hasErr(levelVocab([{ level: 'B7', ar: 'مرحبا', he: 'שלום', items: ['w.salam'] }]), /level "B7" is not one of/));
check('the same word twice is an error', hasErr(levelVocab([{ level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.salam'] }, { level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.salam'] }]), /listed twice/));
const lvTier = (importance) => mutated((edit, tmp) => {
  edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.salam').importance = importance; });
  fs.mkdirSync(path.join(tmp, 'reference'));
  writeY(tmp, 'reference/level-vocab.yaml', { levels: LEVELS, words: [{ level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'] }] });
});
check('an A1 word whose item is tier 4-5 is a warning (CX-01)', hasWarn(lvTier(5), /A1 word, but w\.salam has importance 5/) && !hasWarn(lvTier(2), /A1 word, but/));
const lvCatchUp = levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u01' }]);
check('a word waiting for a catch-up lesson in an existing unit passes (ADR 0023)', lvErrors(lvCatchUp).length === 0, JSON.stringify(lvErrors(lvCatchUp)));
check('catch-up words are counted in one warning', lvCatchUp.json.warnings.some((w) => /1 of 1 A1 core words wait for a catch-up lesson/.test(w.message)));
check('catchUp for a unit that is not written is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u40' }]), /catchUp u40 is not a unit yet/));
check('catchUp with items is an error', hasErr(levelVocab([{ level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.salam'], catchUp: 'u01' }]), /exactly one of items/));
check('catchUp with late or belongs is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u01', belongs: 'u01' }]), /late and belongs are for plan only/));
check('a taught word that is not one of its items\' forms is an error (audit SRC-06)', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', items: ['w.salam'] }]), /none of w\.salam teaches or accepts هدول/));
const lvLemma = levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', items: ['w.salam'], lemma: true }]);
check('lemma: true lets a dictionary form stand for the forms its items teach', lvErrors(lvLemma).length === 0, JSON.stringify(lvErrors(lvLemma)));
check('lemma on a planned word is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u01', lemma: true }]), /lemma is for a taught word/));
check('a level whose section exists with no words is an error', hasErr(levelVocab([{ level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.salam'] }], 'u17'), /units of A2's section \(u17-u24\) exist but no A2 core words/));
const lvVerifiable = (verifiable) => mutated((edit, tmp) => {
  fs.mkdirSync(path.join(tmp, 'reference'));
  writeY(tmp, 'reference/level-vocab.yaml', { levels: LEVELS, verifiable, words: [{ level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'] }] });
});
check('verifiable lists levels of the file (ADR 0027)', lvErrors(lvVerifiable(['A1', 'A2'])).length === 0 && hasErr(lvVerifiable(['B7']), /verifiable: "B7" is not one of/) && hasErr(lvVerifiable('A1'), /verifiable must be a list/));

console.log('ADR 0035: extension words in the level vocabulary (extra: true)');
const lvExtra = levelVocab([
  { level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'], extra: true },
  { level: 'A1', ar: 'هدول', he: 'אלה', extra: true },
  { level: 'A1', ar: 'هداك', he: 'ההוא', plan: 'u33', extra: true },
  { level: 'A2', ar: 'جامعة', he: 'אוניברסיטה', catchUp: 'u01', extra: true },
]);
check('an extension word passes taught, with no unit, planned after its level, or in a released unit', lvErrors(lvExtra).length === 0, JSON.stringify(lvErrors(lvExtra)));
check('extension words are in no late or catch-up count', !lvExtra.json.warnings.some((w) => /reach learners after|wait for a catch-up lesson/.test(w.message)), JSON.stringify(lvExtra.json.warnings.filter((w) => w.file === 'reference/level-vocab.yaml')));
const lvExtraMixed = levelVocab([
  { level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u01' },
  { level: 'A1', ar: 'هداك', he: 'ההוא', catchUp: 'u01', extra: true },
  { level: 'A1', ar: 'هديك', he: 'ההיא', plan: 'u33', late: true },
  { level: 'A1', ar: 'هدوليك', he: 'ההם', plan: 'u33', extra: true },
]);
check('the catch-up count is of core words', lvExtraMixed.json.warnings.some((w) => /1 of 2 A1 core words wait for a catch-up lesson/.test(w.message)), JSON.stringify(lvExtraMixed.json.warnings.filter((w) => w.file === 'reference/level-vocab.yaml')));
check('the late count is of core words', lvExtraMixed.json.warnings.some((w) => /1 of 2 A1 core words reach learners after u16 \(0 taught late, 1 planned late\)/.test(w.message)), JSON.stringify(lvExtraMixed.json.warnings.filter((w) => w.file === 'reference/level-vocab.yaml')));
check('extra other than true is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', catchUp: 'u01', extra: false }]), /extra is true or absent/));
check('an extension word with two of items, plan and catchUp is an error', hasErr(levelVocab([{ level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'], catchUp: 'u01', extra: true }]), /at most one of items/));
check('late on an extension word is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u33', late: true, extra: true }]), /an extension word has no deadline/));
check('belongs on an extension word is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u33', belongs: 'u07', extra: true }]), /an extension word has no deadline/));
check('an extension word planned for a unit that exists is an error', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', plan: 'u01', extra: true }]), /planned for u01, which exists/));
check('an extension word still names real items and one of their forms', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', items: ['w.nope'], extra: true }]), /unknown lexicon item w\.nope/) && hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', items: ['w.salam'], extra: true }]), /none of w\.salam teaches or accepts هدول/));
const lvExtraTier = mutated((edit, tmp) => {
  edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.salam').importance = 5; });
  fs.mkdirSync(path.join(tmp, 'reference'));
  writeY(tmp, 'reference/level-vocab.yaml', { levels: LEVELS, words: [{ level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'], extra: true }] });
});
check('an A1 extension word is not held to tier 1-2', !hasWarn(lvExtraTier, /A1 word, but/));
check('extension words alone are not a level\'s list', hasErr(levelVocab([{ level: 'A1', ar: 'هدول', he: 'אלה', extra: true }, { level: 'A2', ar: 'هداك', he: 'ההוא', catchUp: 'u17' }], 'u17'), /units of A1's section \(u09-u16\) exist but no A1 core words are listed/));

console.log('audit 2026-10-25: MSA in checkpoint tiles and select options; new items never graded (CX-05)');
const cpTileMsa = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => {
  d.checkpoint = { promptHe: 'שיחה', rubricHe: ['א'], turns: [{ speaker: 'user', userTask: 'tile_build', text: SALAM, distractors: ['ماذا'] }] };
}));
check('MSA in a checkpoint tile distractor is an error', hasErr(cpTileMsa, /MSA blocklist hit: "ماذا"/), JSON.stringify(cpTileMsa.json.errors.slice(0, 3)));
const listenOptMsa = mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'listen_select').options[1] = 'ماذا'; }));
check('MSA in a listen_select option is an error', hasErr(listenOptMsa, /MSA blocklist hit: "ماذا"/), JSON.stringify(listenOptMsa.json.errors.slice(0, 3)));
const NEVER_GRADED = /newItem w\.shu is never used by a graded exercise/;
/** w.shu (شو) as a new item of l2 with its intro card, plus `extra(l2)`. */
const shuNew = (extra) => mutated((edit) => {
  edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.shu').introducedIn = 'u01.l2'; });
  edit('units/u01-test/unit.yaml', (d) => { d.newItems.push('w.shu'); });
  edit(L2, (d) => { d.newItems.push('w.shu'); d.exercises.splice(1, 0, { kind: 'intro_card', item: 'w.shu' }); extra(d); });
});
const shuDistractorOnly = shuNew((d) => { d.exercises.find((e) => e.kind === 'tile_build').distractors.push('شو'); });
check('a new item seen only on its intro card and as a tile distractor is a warning', shuDistractorOnly.json.warnings.some((w) => NEVER_GRADED.test(w.message)), JSON.stringify(shuDistractorOnly.json.warnings.map((w) => w.message).slice(0, 5)));
check('the never-graded rule is only a warning', !hasErr(shuDistractorOnly, NEVER_GRADED));
const shuListened = shuNew((d) => { d.exercises.find((e) => e.kind === 'listen_select').prompt = 'w.shu'; });
check('a listen_select whose prompt is the item counts as graded', !shuListened.json.warnings.some((w) => NEVER_GRADED.test(w.message)));
const shuInPairs = shuNew((d) => { d.exercises.find((e) => e.kind === 'match_pairs').pairs.push({ ar: { ar: 'شو', heTranslit: 'שו' }, he: 'what' }); });
check('a match pair with the item counts as graded', !shuInPairs.json.warnings.some((w) => NEVER_GRADED.test(w.message)));
check('the valid fixture has no never-graded warning', !v.json.warnings.some((w) => /is never used by a graded exercise/.test(w.message)));
console.log('byGender: only the learner\'s own form or the form addressed to the learner (CC-X01)');
const BG_RE = /byGender follows the learner/;
const bgItem = (m, f, he, extra = {}) => ({
  id: 'c.demo_bg', kind: 'chunk', importance: 3, he, reviewStatus: 'draft', introducedIn: 'u01.l1', audio: [],
  text: { ar: `${m[0]} / ${f[0]}`, heTranslit: `${m[1]} / ${f[1]}`, byGender: { m: { ar: m[0], heTranslit: m[1] }, f: { ar: f[0], heTranslit: f[1] } } },
  ...extra,
});
const bgErrors = (item) => withItem(item).json.errors.filter((e) => BG_RE.test(e.message));
check('a byGender item whose Hebrew names a third person is an error ("הוא נפטר")',
  bgErrors(bgItem(['توفّى', 'תְוַפַּא'], ['توفّت', 'תְוַפַּת'], ['הוא נפטר', 'היא נפטרה'])).length === 1);
check('a third-person pronoun with niqqud or {m|f} markup is caught too ("היה לוֹ")',
  bgErrors(bgItem(['كان عنده', 'כַּאן עִנְדוֹ'], ['كان عندها', 'כַּאן עִנְדְהַא'], ['{היה לוֹ|היה לה}'])).length === 1);
check('byGender forms that differ by a third-person suffix (عنده / عندها) are an error even with neutral Hebrew',
  bgErrors(bgItem(['شو شكلو؟', 'שוּ שַכְּלוֹ?'], ['شو شكلها؟', 'שוּ שַכְּלְהַא?'], ['מה המראה'])).length === 1);
check('byGender forms that differ as a third-person verb (راح / راحت, بيقدر / بتقدر) are an error',
  bgErrors(bgItem(['ما راح', 'מַא רַאח'], ['ما راحت', 'מַא רַאחַת'], ['לא הלך'])).length === 1 &&
  bgErrors(bgItem(['بيقدر', 'בִּיאְדַר'], ['بتقدر', 'בְּתִאְדַר'], ['יכול'])).length === 1 &&
  bgErrors(bgItem(['إجا', 'אִגַ\'א'], ['إجت', 'אִגַ\'ת'], ['בא'])).length === 1);
check('the same item written as "A / B" without byGender passes', withItem({
  id: 'c.demo_bg', kind: 'chunk', importance: 3, he: ['הוא נפטר / היא נפטרה'], reviewStatus: 'draft', introducedIn: 'u01.l1', audio: [],
  text: { ar: 'توفّى / توفّت', heTranslit: 'תְוַפַּא / תְוַפַּת' },
}).json.errors.filter((e) => BG_RE.test(e.message)).length === 0);
check('addressee and learner forms pass (تعال / تعالي "{בוא|בואי}", تعبان / تعبانة, رحت / رحتي)',
  bgErrors(bgItem(['تعال', 'תַעַאל'], ['تعالي', 'תַעַאלִי'], ['{בוא|בואי}'])).length === 0 &&
  bgErrors(bgItem(['تعبان', 'תַּעְבַּאן'], ['تعبانة', 'תַּעְבַּאנֶה'], ['עייף / עייפה'])).length === 0 &&
  bgErrors(bgItem(['وين رحت؟', 'וֵין רֻחְת?'], ['وين رحتي؟', 'וֵין רֻחְתִי?'], ['לאן הלכת?'])).length === 0 &&
  bgErrors(bgItem(['بتقدر تيجي؟', 'בְּתִאְדַר תִּיגִ\'י?'], ['بتقدري تيجي؟', 'בְּתִאְדְרִי תִּיגִ\'י?'], ['{אתה יכול|את יכולה} לבוא?'])).length === 0);
check('words that only contain a pronoun\'s letters are not pronouns ("לוח", "שלום", "להתראות")',
  bgErrors(bgItem(['تعال', 'תַעַאל'], ['تعالي', 'תַעַאלִי'], ['שלום, {בוא|בואי} להתראות ללוח'])).length === 0);

console.log('wave 2 validator rules (audit 2026-10-25)');
const exOf = (d, kind) => d.exercises.find((e) => e && e.kind === kind);
// TCP-04
const laterIntro = mutated((edit) => edit(L1, (d) => { d.exercises.splice(1, 0, { kind: 'intro_card', item: 'w.shu' }); }));
check('TCP-04: an intro_card of an item a later lesson introduces is an error', hasErr(laterIntro, /intro_card of w\.shu, which is introduced later \(u01\.l3\)/), JSON.stringify(laterIntro.json.errors));
check('TCP-04: the valid fixture has no such error', !hasErr(v, /which is introduced later/));
// Dialogue select: the right option is the line's text
const selectOther = mutated((edit) => edit(L2, (d) => { exOf(d, 'dialogue').lines[2].answer = 0; }));
check('a dialogue select whose right option is not the line text is an error', hasErr(selectOther, /the right option "السلام" is not the line's text "مرحبا"/), JSON.stringify(selectOther.json.errors));
const selectMarks = mutated((edit) => edit(L2, (d) => { exOf(d, 'dialogue').lines[2].options[1].ar = 'مَرحبا!'; }));
check('a select option that differs from the line text only by marks or punctuation passes', !hasErr(selectMarks, /is not the line's text/), JSON.stringify(selectMarks.json.errors));
const selectGender = mutated((edit) => edit(L2, (d) => {
  const line = exOf(d, 'dialogue').lines[2];
  line.text = { ar: 'كيفك؟', heTranslit: 'כִּיפַכּ?', byGender: { m: { ar: 'كيفَك؟', heTranslit: 'כִּיפַכּ?' }, f: { ar: 'كيفِك؟', heTranslit: 'כִּיפִכּ?' } } };
  line.options[1] = { ar: 'كيفك؟', heTranslit: 'כִּיפַכּ?', byGender: { m: { ar: 'كيفَك؟', heTranslit: 'כִּיפַכּ?' }, f: { ar: 'كيفك يا', heTranslit: 'כִּיפִכּ יַא' } } };
}));
check('a select option checked per learner gender (f form differs)', hasErr(selectGender, /\(f learner\)/), JSON.stringify(selectGender.json.errors));
// Every learner turn has hintHe
const noHint = mutated((edit) => edit(L1, (d) => { delete exOf(d, 'dialogue').lines[1].hintHe; }));
check('a learner turn without hintHe is an error', hasErr(noHint, /learner turn \(speaker: user\) needs a non-empty hintHe/), JSON.stringify(noHint.json.errors));
const blankHint = mutated((edit) => edit(L2, (d) => { exOf(d, 'dialogue').lines[2].hintHe = '  '; }));
check('a blank hintHe on a select turn is an error', hasErr(blankHint, /needs a non-empty hintHe/));
const cpNoHint = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => {
  d.checkpoint = { promptHe: 'ש', rubricHe: ['ר'], turns: [{ speaker: 'sara', text: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } }, { speaker: 'user', text: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }, userTask: 'speak' }] };
}));
check('a checkpoint learner turn without hintHe is an error too', hasErr(cpNoHint, /checkpoint|learner turn/) && cpNoHint.json.errors.some((e) => /^checkpoint\.turns\[1\]/.test(e.path) && /hintHe/.test(e.message)), JSON.stringify(cpNoHint.json.errors));
// Unicode hygiene (built from code points so the source shows no invisible characters)
const ch = (cp) => String.fromCodePoint(cp);
const uniMut = (fn) => mutated((edit) => edit(L1, (d) => { fn(exOf(d, 'read_select')); }));
check('a Persian yeh in Arabic is an error', hasErr(uniMut((e) => { e.prompt.ar = `مرحبا ${ch(0x06cc)}`; }), /Persian yeh/));
check('a Persian keheh in Arabic is an error', hasErr(uniMut((e) => { e.prompt.ar = `${ch(0x06a9)}يفك`; }), /Persian keheh/));
check('an Arabic presentation form (lam-alef ligature) is an error', hasErr(uniMut((e) => { e.prompt.ar = `${ch(0xfefb)} مرحبا`; }), /presentation form/));
check('a bidi control character in Hebrew copy is an error', hasErr(uniMut((e) => { e.options[0] = `hello${ch(0x200f)}`; }), /bidi control/));
check('a zero-width joiner in heTranslit is an error', hasErr(uniMut((e) => { e.prompt.heTranslit = `מַרְחַ${ch(0x200d)}בַּא`; }), /zero-width/));
check('the valid fixture has no unicode-hygiene error', !hasErr(v, /Persian|presentation form|bidi control|zero-width/));
// TCP-06: MSA inside {ar:} in Hebrew copy
const tipMsa = mutated((edit) => edit(L1, (d) => { d.exercises.push({ kind: 'tip_card', titleHe: 'טיפ', bodyHe: 'אצלנו לא אומרים {ar:ماذا}' }); }));
check('TCP-06: MSA inside {ar:} in a tip card is a warning (not an error)', hasWarn(tipMsa, /MSA blocklist hit: "ماذا".*in Arabic markup/) && !hasErr(tipMsa, /in Arabic markup/), JSON.stringify(tipMsa.json.warnings.slice(0, 3)));
const explainMsa = mutated((edit) => edit(L1, (d) => { exOf(d, 'read_select').explainHe = 'לא {ar:ليس}'; }));
check('TCP-06: an MSA pattern inside {ar:} in explainHe warns', hasWarn(explainMsa, /MSA pattern hit: laysa in Arabic markup/));
const contrastMsa = mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].msaContrast = { ar: 'ماذا', note: 'בספרותית {ar:ماذا}' }; }));
check('TCP-06: {ar:} under msaContrast is not linted', !hasWarn(contrastMsa, /in Arabic markup/));
// TCP-07: fill_gap structure
const fillGap = (fn) => mutated((edit) => edit(L1, (d) => { fn(exOf(d, 'fill_gap')); }));
const gapFar = fillGap((e) => { e.gapIndex = 99; });
check('TCP-07: a gapIndex past the last word is an error', hasErr(gapFar, /gapIndex 99 is past the last word of "مرحبا كيفك" \(2 words\)/), JSON.stringify(gapFar.json.errors));
const gapWrong = fillGap((e) => { e.answer = 1; });
check('TCP-07: a gap word that is not the right option is an error', hasErr(gapWrong, /word 0 of "مرحبا كيفك" is "مرحبا", not the right option "سلام"/), JSON.stringify(gapWrong.json.errors));
check('TCP-07: a written ___ at the gap passes', !hasErr(fillGap((e) => { e.sentence = { ar: '___ كيفك', heTranslit: '___ קיפַק' }; }), /gapIndex/));
const gapGender = fillGap((e) => { e.gapIndex = 1; e.options = ['كيفك', 'سلام']; e.sentence = { ar: 'مرحبا كيفك', heTranslit: 'מַרְחַבַּא קיפַק', byGender: { m: { ar: 'مرحبا كيفَك', heTranslit: 'מַרְחַבַּא קִיפַכּ' }, f: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } } }; });
check('TCP-07: the gap is checked in every gender form', hasErr(gapGender, /past the last word of "مرحبا" \(f learner\)/), JSON.stringify(gapGender.json.errors));
const gapTr = fillGap((e) => { e.sentence.heTranslit = 'מַרְחַבַּא'; });
check('TCP-07: Arabic and transliteration word counts that differ warn', hasWarn(gapTr, /2 Arabic words but 1 in heTranslit/) && !hasErr(gapTr, /heTranslit/));
check('TCP-07: the valid fixture fill_gaps pass', !hasErr(v, /gapIndex/));

check('a heTranslit with ב for ب without dagesh is an error (CA-01)', hasErr(mutated((edit) => edit(L1, (d) => {
  d.exercises.find((e) => e.kind === 'fill_gap').sentence.heTranslit = 'מַרְחַבַא קיפַק';
})), /ב without dagesh/));

const arOutside = (text) => mutated((edit) => edit(L1, (d) => { d.exercises.find((e) => e.kind === 'fill_gap').explainHe = text; }));
check('Arabic outside {ar:} in Hebrew copy is a warning (QA-07)', hasWarn(arOutside('אומרים مرحبا'), /outside \{ar:/) && arOutside('אומרים مرحبا').code === 0);
check('...and Arabic inside {ar:} is not', !hasWarn(arOutside('אומרים {ar:مرحبا}'), /outside \{ar:/));

const msaNote = (m) => mutated((edit) => edit('lexicon/items.yaml', (d) => { d.items[0].msaContrast = m; }));
check('an msaContrast note with authoring words or Latin is a warning (CB-03)', hasWarn(msaNote({ ar: 'أهلاً', note: 'בבלוק-ליסט' }), /authoring words or Latin/) && hasWarn(msaNote({ ar: 'أهلاً', note: 'בדיבור marhaba' }), /authoring words or Latin/));
check('...a learner sentence with {ar:} passes', !hasWarn(msaNote({ ar: 'تحية', note: 'כך כותבים בספרים; בדיבור {ar:مرحبا}' }), /authoring words|spelled like/));
check('an msaContrast spelled like the spoken word is a warning (CB-03)', hasWarn(msaNote({ ar: 'مرحبا', note: 'אותו דבר' }), /spelled like the spoken word/));

const introRun = (n) => mutated((edit) => edit(L1, (d) => {
  const intros = d.exercises.filter((e) => e.kind === 'intro_card');
  d.exercises = [...Array(n).fill(intros[0]), ...d.exercises.filter((e) => e.kind !== 'intro_card'), ...intros];
}));
check('more than 3 intro cards in a row is a warning (PED-02)', hasWarn(introRun(4), /More than 3 intro cards in a row/));
check('...3 in a row is not', !hasWarn(mutated((edit) => edit(L1, (d) => {
  const intros = d.exercises.filter((e) => e.kind === 'intro_card');
  const others = d.exercises.filter((e) => e.kind !== 'intro_card');
  d.exercises = intros.flatMap((c, i) => (i % 3 === 2 ? [c, ...others.splice(0, 1)] : [c])).concat(others);
})), /More than 3 intro cards in a row/));

console.log('ADR 0019 §1: say_he_to_ar recalls an earlier unit (CC-X02)');
/** The valid fixture with a second unit u02 copied from u01; `mutate(edit)` edits the copy. */
const withSecondUnit = (mutate) => mutated((edit, tmp) => {
  fs.cpSync(path.join(tmp, 'units/u01-test'), path.join(tmp, 'units/u02-test'), { recursive: true });
  edit('units/u02-test/unit.yaml', (d) => { d.id = 'u02'; });
  if (mutate) mutate(edit);
});
const noRecall = /no say_he_to_ar of this unit recalls a sentence of an earlier unit/;
check('a unit whose say_he_to_ar repeats an earlier unit\'s sentence has no recall warning', !hasWarn(withSecondUnit(), noRecall));
check('a unit whose say_he_to_ar are all new gets the recall warning', hasWarn(withSecondUnit((edit) => edit('units/u02-test/l2.yaml', (d) => {
  for (const e of d.exercises) if (e.kind === 'say_he_to_ar') e.target = { ar: 'مرحبا السلام', heTranslit: 'מַרְחַבַּא אִסַּלַאם' };
})), noRecall));
check('the first unit never gets the recall warning', !hasWarn(mutated(() => {}), noRecall));

console.log('CX-03: tier 1-3 words come back within the next 4 units');
const withUnits = (n, mutate) => mutated((edit, tmp) => {
  for (let i = 2; i <= n; i++) {
    const id = `u0${i}`;
    fs.cpSync(path.join(tmp, 'units/u01-test'), path.join(tmp, `units/${id}-test`), { recursive: true });
    edit(`units/${id}-test/unit.yaml`, (d) => { d.id = id; });
  }
  if (mutate) mutate(edit);
});
const unused = (edit) => edit('lexicon/items.yaml', (d) => {
  d.items.push({ id: 'w.qunfud', kind: 'word', importance: 2, text: { ar: 'قنفذ', heTranslit: 'קֻנְפֻד' }, he: ['קיפוד'],
    reviewStatus: 'draft', introducedIn: 'u01.l1', audio: [] });
});
const notRecycled = /appear in none of the next 4 units \(CX-03.*w\.qunfud/;
check('a word the next 4 units use gets no recycling warning', !hasWarn(withUnits(5), /CX-03.*w\.marhaba/));
check('a tier-2 word the next 4 units never use gets the recycling warning', hasWarn(withUnits(5, unused), notRecycled));
check('no recycling warning while fewer than 4 units follow', !hasWarn(withUnits(4, unused), /CX-03/));

console.log('Form tip cards: every form with its meaning (Ben, 2026-11-05)');
const formTip = (titleHe, examples) => mutated((edit) => edit(L1, (d) => {
  d.exercises.push({ kind: 'tip_card', titleHe, bodyHe: 'הסיומת אומרת של מי', ...(examples ? { examples } : {}) });
}));
const exM = (ar, heTranslit, meaningHe) => ({ ar, heTranslit, ...(meaningHe ? { meaningHe } : {}) });
const mine = exM('اسمي', 'אִסְמִי', 'השם שלי');
const his = exM('اسمو', 'אִסְמוֹ', 'השם שלו');
check('a form card without examples gets a warning', hasWarn(formTip('{ar:ـي} ו-{ar:ـو}'), /explains a form but shows 0 example/));
check('a form card with one example gets a warning', hasWarn(formTip('{ar:ـي} ו-{ar:ـو}', [mine]), /explains a form but shows 1 example/));
check('a form example without meaningHe gets a warning', hasWarn(formTip('{ar:ـي} ו-{ar:ـو}', [mine, exM('اسمو', 'אִסְמוֹ')]), /1 of its examples have no meaningHe/));
check('a suffix the title names that no example shows gets a warning', hasWarn(formTip('{ar:ـي} ו-{ar:ـها}', [mine, his]), /title names -ها but no example/));
const full = formTip('{ar:ـي} ו-{ar:ـو}', [mine, his]);
check('a form card that shows every form with its meaning passes clean', full.code === 0 && !hasWarn(full, /tip_card/), JSON.stringify(full.json?.warnings));
check('a card that explains no form needs no examples', !hasWarn(mutated((edit) => edit(L1, (d) => { d.exercises.push({ kind: 'tip_card', titleHe: 'טיפ', bodyHe: 'אומרים {ar:مرحبا}' }); })), /tip_card/));
check('an empty meaningHe is an error', hasErr(formTip('{ar:ـي} ו-{ar:ـو}', [mine, { ...his, meaningHe: ' ' }]), /meaningHe must be a non-empty string/));

console.log('E4: spoken spellings the transliteration check accepts, and slips it still catches');
const translitWarns = (ar, heTranslit, extra = {}) => {
  let warned = false;
  checkTranslitTree({ ar, heTranslit, ...extra }, '', () => { warned = true; });
  return warned;
};
for (const [ar, he, why] of [
  ['لو سمحتِ', 'לוֹ סַמַחְתִי', 'the feminine -i of a final kasra'],
  ['غرفة النوم', 'ע׳ֻרְפֶת אִנּוֹם', 'ة read t in a construct'],
  ['منوّر بأهله.', 'מְנַוַּר בְּאַהְלוֹ', 'a pronoun ـه read -o'],
  ['راحوا', 'רַאחוּ', 'the silent alif of ـوا'],
  ['طبعا', 'טַבְּעַן', 'a final alif read -an'],
  ['إذا بدّك', 'אִזַא בִּדַּכּ', 'ذ read z'],
  ['بالآخر', 'בִּלְאַאכִר', 'آ as אא'],
  ['رح أجي، إن شاء الله.', 'רַח אַגִ׳י, אִנְשַאללַה', 'spacing in a set phrase'],
  ['والله ما بعرف.', 'וַלְלַה מַא בַּעְרַף', 'a word said otherwise than spelled'],
  ['ع الوقت', 'עַ לְוַאאְת', 'the article after a vowel'],
  ['كيفك؟', 'כִּיפַכּ / כִּיפִכּ', 'both address forms for one spelling'],
  ['الله يسلمك!', 'אַלְלַה יְסַלְמַכּ / יְסַלְמִכּ!', 'a later form giving only the changed word'],
  ['كيفِك؟', 'כִּיפִכּ? (לאישה)', 'a note in brackets'],
]) check(`heTranslit: ${why} is accepted`, !translitWarns(ar, he));
check('heTranslit: a variant list (hearAlso) is not compared', !translitWarns('قهوة', 'אַהְוֶה', { hearAlso: [{ ar: 'قهوة', heTranslit: 'גַהְוֶה' }] }));
check('heTranslit: a wrong letter still warns', translitWarns('مرحبا', 'מַרְחַבַּת'));
check('heTranslit: a missing word still warns', translitWarns('أنا من حيفا', 'אַנַא חֵיפַא'));
check('heTranslit: ת for a ة that is not there still warns', translitWarns('بيت', 'בֵּית בֵּית'));
check('MSA in Hebrew copy that names it as book Arabic is a declared contrast', MSA_CONTRAST_CUE.test('בספרים כותבים {ar:هذا}, אבל בדיבור לא אומרים אותו.'));
check('MSA in Hebrew copy with no such words is not', !MSA_CONTRAST_CUE.test('אומרים {ar:أريد} קפה.'));
check('a possessive on a word listed with "my" is the same word', tokenKnown('أختها', new Set(['اختي'])) && tokenKnown('بدّك', new Set(['بدي'])));
check('the feminine of a listed adjective is the same word', tokenKnown('قريبة', new Set(['قريب'])));

console.log('Pick before recall (Ben, 2026-11-27)');
const PICK_FIRST = /from memory before any exercise where the learner picks it/;
/** L1 with exercise kind `kind` moved to just after the intro card of w.marhaba (optionally after `after` too). */
const pickMut = (kind, after = []) => mutated((edit) => edit(L1, (d) => {
  const intro = d.exercises.findIndex((e) => e.kind === 'intro_card');
  const take = (k) => d.exercises.splice(d.exercises.findIndex((e) => e.kind === k), 1)[0];
  const moved = [...after.map(take), take(kind)];
  d.exercises.splice(intro + 1, 0, ...moved);
}));
check('the valid fixture picks before it types', !hasErr(v, PICK_FIRST));
const typedFirst = pickMut('type_ar');
check('a new item typed (type_ar) before any pick of it is an error', hasErr(typedFirst, PICK_FIRST) && typedFirst.json.errors.some((e) => PICK_FIRST.test(e.message) && e.message.includes('w.marhaba')));
check('...so is a dictation (listen_type)', hasErr(pickMut('listen_type'), PICK_FIRST));
check('...and a match_pairs before it is a pick', !hasErr(pickMut('type_ar', ['match_pairs']), PICK_FIRST));
check('...and so is a tile_build (picks tiles)', !hasErr(pickMut('type_ar', ['tile_build']), PICK_FIRST));
check('...but a speak (repeats what is on screen) is not', hasErr(pickMut('type_ar', ['speak']), PICK_FIRST));
const sayFirst = mutated((edit) => edit(L1, (d) => {
  const intro = d.exercises.findIndex((e) => e.kind === 'intro_card');
  d.exercises.splice(intro + 1, 0, { kind: 'say_he_to_ar', promptHe: 'שלום', target: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } });
}));
check('a say_he_to_ar of a new item before any pick of it is an error (it is typed when speaking is off)', hasErr(sayFirst, PICK_FIRST));
const reviewTyped = mutated((edit) => edit(L2, (d) => {
  d.exercises.unshift({ kind: 'type_ar', promptHe: 'שלום', answers: ['مرحبا'] });
}));
check('an item of an earlier lesson may be typed at once', !hasErr(reviewTyped, PICK_FIRST));

// ADR 0028 §3 (I46): new combinations.
{
  const { countNewCombinations, warnFewNewCombinations } = await import('./new-combinations.mjs');
  const T = (ar) => ({ ar, heTranslit: 'x' });
  const say = (ar) => ({ kind: 'say_he_to_ar', promptHe: 'p', target: T(ar) });
  const units = (unitId) => [
    { file: 'a/unit.yaml', unitId: 'u01', lessons: [{ id: 'u01.l1', exercises: [{ kind: 'speak', target: T('بدّي قهوة.') }, { kind: 'dialogue', lines: [{ speaker: 'sara', text: T('وين البيت؟') }] }] }] },
    { file: 'b/unit.yaml', unitId, lessons: [{ id: `${unitId}.l1`, exercises: [
      say('بدّي قهوة'), // shown whole in u01 (punctuation ignored)
      say('مرحبا'), // a lexicon item's own text
      say('بدّي بيت'), // new
      say('بدّي بيت'), // the same target again: no longer new
      { kind: 'tile_build', promptHe: 'p', answer: T('وين القهوة؟'), distractors: ['بيت'] }, // new; a distractor is not a line
      { kind: 'type_ar', promptHe: 'p', answers: ['وين البيت'] }, // a dialogue line of u01
    ] }] },
  ];
  const stats = countNewCombinations(units('u02'), ['مرحبا', 'بيت']);
  check('new combinations: a target shown whole earlier, an item text and a repeat are not new', stats[1].say.total === 4 && stats[1].say.fresh === 1, JSON.stringify(stats[1]));
  check('new combinations: tile_build and type_ar are counted apart', stats[1].build.total === 2 && stats[1].build.fresh === 1, JSON.stringify(stats[1]));
  const warned = (unitId) => { const w = []; warnFewNewCombinations(countNewCombinations(units(unitId), ['مرحبا', 'بيت']), { warn: (...a) => w.push(a) }); return w; };
  check('new combinations: no warning before u34', warned('u02').length === 0);
  check('new combinations: under a third warns from u34', warned('u34').length === 1 && /1 of 4 say_he_to_ar/.test(warned('u34')[0][2]), JSON.stringify(warned('u34')));
}

console.log('ADR 0035 §3: extension lessons, off the path');
{
  // u01's l2 beside the path: it introduces w.salam.
  const asExtra = (edit) => edit('units/u01-test/unit.yaml', (d) => { d.lessons = ['l1']; d.extras = ['l2']; });
  const readL2 = (tmp) => parse(fs.readFileSync(path.join(tmp, L2), 'utf-8'));
  const write = (tmp, rel, data) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), stringify(data)); };
  const ok = mutated(asExtra);
  check('an extension lesson is held to the lesson rules and passes', ok.code === 0, JSON.stringify(ok.json?.errors));
  check('an extension lesson file is not reported as unlisted', !ok.json?.warnings.some((w) => /not listed/.test(w.message)), JSON.stringify(ok.json?.warnings));
  // l3, a path lesson after it, that tests w.salam without introducing it.
  const testsExtra = mutated((edit, tmp) => {
    asExtra(edit);
    const l2 = readL2(tmp);
    write(tmp, 'units/u01-test/l3.yaml', { ...l2, id: 'u01.l3', newItems: [], reviewItems: ['w.salam'], exercises: l2.exercises.filter((e) => e.kind !== 'intro_card') });
    edit('units/u01-test/unit.yaml', (d) => { d.lessons = ['l1', 'l3']; });
  });
  check('a path lesson never tests an item only an extension lesson introduces', hasErr(testsExtra, /tests w\.salam, which only the extension lesson u01\.l2 introduces/), JSON.stringify(testsExtra.json?.errors));
  const reintroduces = mutated((edit, tmp) => {
    asExtra(edit);
    write(tmp, 'units/u01-test/l3.yaml', { ...readL2(tmp), id: 'u01.l3', newItems: [] });
    edit('units/u01-test/unit.yaml', (d) => { d.lessons = ['l1', 'l3']; });
  });
  check('a path lesson shows no intro card of an extension lesson\'s item', hasErr(reintroduces, /intro_card of w\.salam, which the extension lesson u01\.l2 introduces/), JSON.stringify(reintroduces.json?.errors));
  // u02: its own extension lesson uses u01's extension item.
  const otherUnit = mutated((edit, tmp) => {
    asExtra(edit);
    const l1 = parse(fs.readFileSync(path.join(tmp, L1), 'utf-8'));
    const l2 = readL2(tmp);
    write(tmp, 'units/u02-test/unit.yaml', { ...parse(fs.readFileSync(path.join(tmp, 'units/u01-test/unit.yaml'), 'utf-8')), id: 'u02', newItems: [], lessons: ['l1'], extras: ['l2'] });
    write(tmp, 'units/u02-test/l1.yaml', { ...l1, id: 'u02.l1', newItems: [] });
    write(tmp, 'units/u02-test/l2.yaml', { ...l2, id: 'u02.l2', newItems: [], reviewItems: ['w.salam'], exercises: l2.exercises.filter((e) => e.kind !== 'intro_card') });
  });
  check('an extension lesson never uses another unit\'s extension item', hasErr(otherUnit, /uses w\.salam, which the extension lesson u01\.l2 introduces/), JSON.stringify(otherUnit.json?.errors));
  const both = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.extras = ['l2']; }));
  check('a lesson is on the path or beside it, not both', hasErr(both, /l2 is in both lessons and extras/));
  const missing = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.extras = ['l9']; }));
  check('a missing extension lesson file is an error', hasErr(missing, /Lesson file missing: l9\.yaml/));
  const badKey = mutated((edit) => edit('units/u01-test/unit.yaml', (d) => { d.extras = ['extra1']; }));
  check('extras are named like lesson files', hasErr(badKey, /named like a lesson file/));
  const vocab = (extra) => mutated((edit, tmp) => {
    asExtra(edit);
    fs.mkdirSync(path.join(tmp, 'reference'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'reference', 'level-vocab.yaml'), stringify({ levels: { A1: ['u01', 'u16'] }, words: [
      { level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.marhaba'] },
      { level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'], ...(extra ? { extra: true } : {}) },
    ] }));
  });
  check('a core word taught only by an extension lesson is an error', hasErr(vocab(false), /a core word, but only extension lessons teach it \(u01\.l2\)/), JSON.stringify(vocab(false).json?.errors));
  check('an extension word may be taught by an extension lesson', !hasErr(vocab(true), /only extension lessons teach it/));

  // ADR 0035 §1: a lesson of the path whose new items are mostly extension words (l2 teaches w.salam alone).
  const MARHABA = { level: 'A1', ar: 'مرحبا', he: 'שלום', items: ['w.marhaba'] };
  const SALAM_EXTRA = { level: 'A1', ar: 'السلام', he: 'שלום', items: ['w.salam'], extra: true };
  const MOSTLY = /teaches mostly extension words/;
  const KEPT_FILE = 'reference/path-extension-lessons.yaml';
  const keptErr = (r, re) => r.json && r.json.errors.some((e) => e.file === KEPT_FILE && re.test(e.message));
  /** The level list `words`; `kept` is path-extension-lessons.yaml when given; `more` edits the copy further. */
  const onPath = (words, kept, more) => mutated((edit, tmp) => {
    write(tmp, 'reference/level-vocab.yaml', { levels: { A1: ['u01', 'u16'] }, words });
    if (kept !== undefined) write(tmp, KEPT_FILE, kept);
    more?.(edit, tmp);
  });
  /** w.shu as a second new item of l2, with its intro card. */
  const shuInL2 = (edit) => {
    edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.shu').introducedIn = 'u01.l2'; });
    edit('units/u01-test/unit.yaml', (d) => { d.newItems.push('w.shu'); });
    edit(L2, (d) => { d.newItems.push('w.shu'); d.exercises.splice(1, 0, { kind: 'intro_card', item: 'w.shu' }); });
  };
  const mostly = onPath([MARHABA, SALAM_EXTRA]);
  check('a path lesson that teaches mostly extension words is an error', mostly.json?.errors.some((e) => e.file === L2 && /u01\.l2 teaches mostly extension words \(1 of its 1 new items: w\.salam\)/.test(e.message)), JSON.stringify(mostly.json?.errors));
  check('the error says where such a lesson goes', hasErr(mostly, /listed under the unit's extras/) && hasErr(mostly, /reference\/path-extension-lessons\.yaml/));
  check('the same lesson beside the path passes', !hasErr(vocab(true), MOSTLY), JSON.stringify(vocab(true).json?.errors));
  check('a lesson of core words passes', !hasErr(onPath([MARHABA, { ...SALAM_EXTRA, extra: undefined }]), MOSTLY));
  check('a new item with no row is not an extension word', !hasErr(onPath([MARHABA]), MOSTLY));
  const SHU = { level: 'A1', ar: 'شو', he: 'מה', items: ['w.shu'] };
  check('half of the new items is not mostly', !hasErr(onPath([MARHABA, SALAM_EXTRA, SHU], undefined, shuInL2), MOSTLY));
  check('an item counts as extension only when every row of it is an extension row', !hasErr(onPath([MARHABA, SALAM_EXTRA, { level: 'A1', ar: 'السلام', he: 'ברכה', items: ['w.salam'] }]), MOSTLY));
  const bothExtra = onPath([MARHABA, SALAM_EXTRA, { ...SHU, extra: true }], undefined, shuInL2);
  check('every extension item of the lesson is named', hasErr(bothExtra, /2 of its 2 new items: w\.salam, w\.shu/), JSON.stringify(bothExtra.json?.errors));
  // The lessons that stay on the path, each with its reason.
  const kept = onPath([MARHABA, SALAM_EXTRA], { lessons: { 'u01.l2': 'a later path lesson uses السلام' } });
  check('a lesson listed with its reason stays on the path', !hasErr(kept, MOSTLY) && !kept.json?.errors.some((e) => e.file === KEPT_FILE), JSON.stringify(kept.json?.errors));
  check('a listed lesson needs a reason', keptErr(onPath([MARHABA, SALAM_EXTRA], { lessons: { 'u01.l2': ' ' } }), /u01\.l2: give the reason it stays on the path/));
  check('the file maps lesson ids to reasons', keptErr(onPath([MARHABA, SALAM_EXTRA], { lessons: ['u01.l2'] }), /lessons must map a lesson id to the reason/) && keptErr(onPath([MARHABA, SALAM_EXTRA], ['u01.l2']), /lessons must map a lesson id to the reason/));
  check('an entry that is not a path lesson is an error', keptErr(onPath([MARHABA, SALAM_EXTRA], { lessons: { 'u01.l2': 'x', 'u01.l7': 'x' } }), /u01\.l7 is not a lesson of the path/));
  check('an entry of an extension lesson is an error', keptErr(onPath([MARHABA, SALAM_EXTRA], { lessons: { 'u01.l2': 'x' } }, asExtra), /u01\.l2 is an extension lesson \(extras\): remove the entry/));
  check('an entry the lesson no longer needs is an error', keptErr(onPath([MARHABA, SALAM_EXTRA, SHU], { lessons: { 'u01.l2': 'x' } }, shuInL2), /u01\.l2 no longer teaches mostly extension words \(1 of its 2 new items\): remove the entry/));
}

console.log('ADR 0036 §2: the speaking goals');
{
  const course = {
    sections: [
      { id: 1, titleHe: 'א', units: [{ id: 'u01', titleHe: 'א', dir: 'u01-test' }, ...['u02', 'u03', 'u04', 'u05', 'u06'].map((id) => ({ id, titleHe: id }))] },
      { id: 3, titleHe: 'ג', units: [{ id: 'u17', titleHe: 'ג' }] },
    ],
  };
  const goals = () => [
    { id: 'a1.greet', level: 'A1', he: 'לברך ולשאול מה שלום', units: ['u01'], say: ['w.marhaba'] },
    { id: 'a1.two', level: 'A1', he: 'משימה שנייה', units: ['u02'], say: ['w.salam'] },
    { id: 'a1.three', level: 'A1', he: 'משימה שלישית', units: ['u03', 'u04'], say: ['w.salam'] },
    { id: 'a1.four', level: 'A1', he: 'משימה רביעית', units: ['u05'], say: ['w.marhaba', 'w.salam'] },
  ];
  const withGoals = (change, more) => mutated((edit, tmp) => {
    fs.writeFileSync(path.join(tmp, 'course.yaml'), stringify(course));
    const gs = goals();
    change?.(gs);
    fs.mkdirSync(path.join(tmp, 'reference'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'reference', 'speaking-goals.yaml'), stringify({ goals: gs }));
    more?.(edit, tmp);
  });
  const goalErr = (r, re) => r.json && r.json.errors.some((e) => e.file === 'reference/speaking-goals.yaml' && re.test(e.message));
  const good = withGoals();
  check('a goals file by the rules passes', !good.json?.errors.some((e) => e.file === 'reference/speaking-goals.yaml'), JSON.stringify(good.json?.errors));
  check('the id starts with its level', goalErr(withGoals((g) => { g[0].id = 'a2.greet'; }), /starts with its level/));
  check('a unit outside the level is an error', goalErr(withGoals((g) => { g[3].units = ['u05', 'u17']; }), /u17 is outside A1/));
  check('goals are in path order by their last unit', goalErr(withGoals((g) => { [g[1], g[2]] = [g[2], g[1]]; }), /in path order by their last unit/));
  check('a unit leads to one goal at most', goalErr(withGoals((g) => { g[1].units = ['u01', 'u02']; }), /u01 is already in a1\.greet/));
  check('a unit course.yaml does not list is an error', goalErr(withGoals((g) => { g[3].units = ['u05', 'u07']; }), /u07 is not a unit of course\.yaml/));
  check('a level has 4-6 goals', goalErr(withGoals((g) => { g.pop(); }), /A1 has 3 goals/));
  check('the task has no Arabic', goalErr(withGoals((g) => { g[0].he = 'לומר مرحبا'; }), /no Arabic/));
  check('the task has no « » or markup', goalErr(withGoals((g) => { g[0].he = '{לברך|לברכי}'; }), /no « », markup/));
  check('the task fits one line', goalErr(withGoals((g) => { g[0].he = 'א'.repeat(49); }), /49 characters, at most 48/));
  check('say names one or two items', goalErr(withGoals((g) => { g[0].say = []; }), /one or two lexicon items/));
  check('say names lexicon items', goalErr(withGoals((g) => { g[0].say = ['c.nope']; }), /unknown lexicon item "c\.nope"/));
  check('a checkpoint is one of the goal\'s units', goalErr(withGoals((g) => { g[0].checkpoint = 'u02'; }), /checkpoint is one of its units/));
  check('a checkpoint names a unit that has one', goalErr(withGoals((g) => { g[0].checkpoint = 'u01'; }), /u01 has no checkpoint/));
  check('a sentence taught after the goal\'s last unit is an error', goalErr(withGoals((g) => { g[0].say = ['w.shu']; }, (edit) => edit('lexicon/items.yaml', (d) => { d.items.find((i) => i.id === 'w.shu').introducedIn = 'u03.l1'; })), /w\.shu is taught in u03\.l1, after the goal's last unit u01/));
  check('a sentence of an extension lesson is an error', goalErr(withGoals(undefined, (edit) => edit('units/u01-test/unit.yaml', (d) => { d.lessons = ['l1']; d.extras = ['l2']; })), /w\.salam is taught by the extension lesson u01\.l2/));
  check('no goals file, no goal checks', !mutated(() => {}).json?.errors.some((e) => e.file === 'reference/speaking-goals.yaml'));
}

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
