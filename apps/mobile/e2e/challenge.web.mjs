// Web e2e of the REAL lesson flow (no window.__E2E_PLAIN__): the retention + challenge engine (ADR 0008) is on, so
// lessons open with warm-up reviews of due words, exercises are re-presented at higher challenge levels, and Lesson
// Complete shows what the session earned. course.web.mjs plays the authored lists with the engine off; this plays
// u01-u02 (E2E_UNITS to change) the way a learner who answers everything right would meet them, and asserts:
//  - the first lesson has no warm-up; the next one, with every word due (the clock is moved two days on), opens with 1-3
//    "חזרה קצרה" warm-up slots, and transliteration of well-known words (stability seeded to 30 days) sits behind "הצג תעתיק";
//  - answering right raises a challenge level ("האתגר עלה"), after which translate_select / listen_select / tile_build
//    come back as typing exercises, and the script types the answer it derives from course.json;
//  - Lesson Complete shows XP, "מילים שהתחזקו", and a checkpoint passes with its score; with the mic off the speaking
//    checkpoint is an unassessed pass ("בלי בדיקת דיבור הפעם");
//  - Settings: "רמת אתגר" saves and survives a reload.
// Usage: pnpm --filter @app/mobile export:web && pnpm --filter @app/mobile e2e:challenge  (G=f for feminine address,
// CHROMIUM_PATH for the browser). The failed-checkpoint screen needs a speech result below 70%, which the web cannot
// produce (self-check only), so it is not played here.
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(here, '../dist-web');
const server = http.createServer((req, res) => {
  let f = path.join(webDir, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(webDir)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) f = path.join(webDir, 'index.html');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.png': 'image/png', '.json': 'application/json' };
  res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const shotsDir = path.resolve(here, '../e2e-shots'); fs.mkdirSync(shotsDir, { recursive: true });
const course = JSON.parse(fs.readFileSync(path.resolve(here, '../../../generated/content/course.json'), 'utf8'));
const checkpointLesson = (unit) => ({ id: 'checkpoint.' + unit.id, exercises: [{ kind: 'dialogue', lines: unit.checkpoint.turns }] });
const G = process.env.G || 'm';
const only = (process.env.E2E_UNITS || 'u01,u02').split(',').map((x) => x.trim()).filter(Boolean);
const units = course.units.filter((u) => only.includes(u.id));
if (units.length !== only.length || units.some((u, i) => u.id !== course.units[i].id)) {
  console.log(`E2E_UNITS must name existing units starting at the first one: got ${only.join(',')}`);
  process.exit(2);
}

const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 400, height: 860 } });
const errs = [];
const noise = /AbortError: The play\(\) request was interrupted/;
p.on('pageerror', (e) => { if (!noise.test(String(e))) errs.push(String(e)); });
p.on('console', (m) => { if (m.type() === 'error' && !noise.test(m.text())) errs.push(m.text()); });
const problems = [];
const fail = (msg) => { problems.push(msg); console.log('PROBLEM', msg); };

const pause = (ms = 350) => p.waitForTimeout(ms);
const shot = (n) => p.screenshot({ path: `${shotsDir}/challenge-${n}.png` });
const sel = (id) => `[data-testid="${id}"]:visible`;
const visible = async (id) => (await p.locator(sel(id)).count()) > 0;
const click = async (id) => { await p.locator(sel(id)).first().click({ timeout: 8000 }); await pause(); };
const rg = (t) => (t.byGender && t.byGender[G]) ? { ...t, ...t.byGender[G] } : t;
const strip = (s) => s.replace(/[ً-ٰٟ،؟?!.,]/g, '').replace(/\s+/g, ' ').trim();
const digits = (s) => Number.parseInt(s.replace(/[^\d-]/g, ''), 10);

// Time stands still, so a word is due only when the script moves the clock (a card made now is due in 10 minutes).
const T0 = new Date('2026-11-02T09:00:00Z').getTime();
let clockNow = T0;
const setClock = async (ms) => { clockNow = ms; await p.clock.setFixedTime(clockNow); };
await setClock(T0);

// ---- reading the screen ---------------------------------------------------------------------------------------------
async function optionTexts() {
  return p.evaluate(() => [...document.querySelectorAll('[data-testid^="option-"]')]
    .filter((el) => /^option-\d+$/.test(el.getAttribute('data-testid')) && el.offsetParent !== null)
    .map((el) => (el.innerText.split('\n')[0] || '').trim()));
}
const playedExercises = []; // every authored exercise of the lessons played so far (what a warm-up can be made of)
const optionText = (o) => (typeof o === 'string' ? o : rg(o).ar);
/** The answer index of the choice on screen, when exactly one authored exercise (of the lessons played) has these options. */
function authoredChoiceAnswer(texts) {
  const hits = playedExercises.filter((ex) => Array.isArray(ex.options) && ex.options.length === texts.length
    && ex.options.every((o, i) => strip(optionText(o)) === strip(texts[i])));
  const answers = new Set(hits.map((ex) => ex.answer));
  return answers.size === 1 ? [...answers][0] : undefined;
}
const lexiconByArabic = (ar) => Object.values(course.lexicon).filter((it) => [it.text, ...(it.text.byGender ? [rg(it.text)] : [])].some((t) => strip(t.ar) === strip(ar)));

async function typeArabic(ans) {
  const inp = p.getByTestId('typing-input');
  if ((await inp.getAttribute('placeholder')) !== 'כתבו בערבית') await click('mode-toggle');
  await p.getByTestId('typing-input').fill(ans); await pause(); await click('check');
}
async function tiles(text) {
  for (const tok of strip(text).split(/\s+/)) {
    let idx = null;
    for (let k = 0; k < 20 && !idx; k++) { if (k) await pause(300); idx = await p.evaluate((tok) => {
      for (const el of document.querySelectorAll('[data-testid^="tile-"]')) {
        const txt = (el.innerText.split('\n')[0] || '').replace(/[ً-ٰٟ،؟?!.,]/g, '').trim();
        if (txt === tok && el.getAttribute('aria-disabled') !== 'true') return el.getAttribute('data-testid');
      }
      return null;
    }, tok); }
    if (!idx) throw new Error('tile not found: ' + tok);
    await click(idx);
  }
}
// Dialogues are paced (one line at a time): tap "הבא" until the learner's control for this line shows up.
const awaitTask = async (line) => {
  const id = line.userTask === 'speak' ? 'self-ok' : line.userTask === 'select' ? 'option-' + line.answer : 'line-check';
  for (let i = 0; i < 60; i++) {
    if (await visible(id)) break;
    const next = p.locator(sel('dialogue-next')).first();
    if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(250);
  }
  await pause(300);
};
const verdictOf = () => p.locator('[data-testid^="verdict-"]:visible').first().getAttribute('data-testid', { timeout: 5000 }).catch(() => 'no-verdict');

// Transliteration fading: a well-known word (stability >= 21 days, setting on auto) shows "הצג תעתיק" instead of it.
let revealSeen = 0;
let revealTapped = false;
async function noteReveal() {
  const n = await p.locator(sel('translit-reveal')).count();
  if (n === 0) return;
  revealSeen++;
  if (revealTapped) return;
  revealTapped = true;
  await click('translit-reveal');
  if ((await p.locator(sel('translit-reveal')).count()) >= n) fail('tapping "הצג תעתיק" did not reveal the transliteration');
}

// ---- warm-up slots (due reviews that play before the lesson's own exercises) -----------------------------------------
const warmupSlots = {}; // lesson id -> warm-up showings (a wrong answer shows the slot again at the end of the lesson)
const brute = {};       // screen text -> choices tried so far, for a generated exercise no authored one matches
let wrongWarmups = 0;
async function solveWarmupSlot(lessonId) {
  warmupSlots[lessonId] = (warmupSlots[lessonId] ?? 0) + 1;
  await noteReveal();
  const key = await p.evaluate(() => document.body.innerText);
  if (await visible('pair-ar-0')) {
    const n = await p.evaluate(() => document.querySelectorAll('[data-testid^="pair-ar-"]').length);
    for (let i = 0; i < n; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); }
  } else if (await visible('self-ok')) {
    await click('self-ok');
  } else if (await visible('typing-input')) {
    // A generated type_translit: the Arabic of one lexicon item is shown, type its transliteration.
    const ar = await p.locator('[lang="ar"]:visible').first().innerText();
    const item = lexiconByArabic(ar)[0];
    if (!item) throw new Error('warm-up typing exercise on an unknown word: ' + ar);
    await p.getByTestId('typing-input').fill(rg(item.text).heTranslit); await pause(); await click('check');
  } else if (await visible('option-0')) {
    const texts = await optionTexts();
    let idx = authoredChoiceAnswer(texts);
    if (idx === undefined) { brute[key] = (brute[key] ?? -1) + 1; idx = brute[key] % texts.length; }
    await click('option-' + idx); await click('check');
  } else {
    await shot('warmup-unsupported');
    throw new Error('warm-up slot of a kind the script cannot answer: ' + key.slice(0, 120).replace(/\n/g, ' | '));
  }
  const v = await verdictOf();
  if (v !== 'verdict-correct') wrongWarmups++;
  await click('continue');
  if (warmupSlots[lessonId] > 12) throw new Error('more than 12 warm-up showings in one lesson');
}
// Some control of the lesson on screen: only then is the chip (rendered with the exercise) worth looking for.
const anySlot = () => p.locator(['continue', 'option-0', 'pair-ar-0', 'self-ok', 'typing-input', 'tile-0', 'dialogue-next'].map(sel).join(', ')).first().waitFor({ timeout: 10000 });
const drainWarmups = async (lessonId) => { await anySlot(); while (await visible('warmup-chip')) { await solveWarmupSlot(lessonId); await anySlot(); } };

// ---- the lesson's own exercises (authored list; a challenge level may have re-presented some of them) -----------------
const transformed = []; // "<lesson>#<index> <authored kind> -> typing"
const promptText = (prompt) => (typeof prompt === 'string' ? course.lexicon[prompt].text : prompt);
async function playExercise(lesson, ei, ex) {
  const tag = `${lesson.id}#${ei} ${ex.kind}`;
  await noteReveal();
  switch (ex.kind) {
    case 'intro_card': case 'grammar_tip': case 'tip_card': await click('continue'); return;
    case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say': case 'fill_gap':
      if (await visible('typing-input')) { // translate_select -> type_ar, listen_select -> listen_type
        transformed.push(tag + ' -> typing');
        await typeArabic(rg(ex.kind === 'translate_select' ? ex.options[ex.answer] : promptText(ex.prompt)).ar);
      } else { await click('option-' + ex.answer); await click('check'); }
      break;
    case 'tile_build':
      if (await visible('typing-input')) { transformed.push(tag + ' -> typing'); await typeArabic(rg(ex.answer).ar); }
      else { await tiles(rg(ex.answer).ar); await click('check'); }
      break;
    case 'tile_build_he': await tiles(ex.answerHe); await click('check'); break;
    case 'type_translit': await p.getByTestId('typing-input').fill(ex.answers[0]); await pause(); await click('check'); break;
    case 'type_ar': case 'listen_type': {
      const ans = ex.kind === 'type_ar' && ex.answersByGender?.[G] ? ex.answersByGender[G][0] : ex.answers[0];
      await typeArabic(ans); break;
    }
    case 'match_pairs': for (let i = 0; i < ex.pairs.length; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); } break;
    case 'speak': case 'speak_respond': await click('self-ok'); break;
    case 'dialogue':
      for (const line of ex.lines) {
        if (!line.userTask) continue;
        await awaitTask(line);
        if (line.userTask === 'speak') await click('self-ok');
        else if (line.userTask === 'select') await click('option-' + line.answer);
        else { await tiles(rg(line.text).ar); await click('line-check'); }
      }
      // Character lines after the last learner turn still wait for "הבא" before the dialogue is done.
      for (let i = 0; i < 20 && !(await p.locator('[data-testid^="verdict-"]:visible').count()); i++) {
        const next = p.locator(sel('dialogue-next')).first();
        if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
        await p.waitForTimeout(400);
      }
      await pause(2500); break;
    default: throw new Error('unhandled ' + ex.kind);
  }
  const v = await verdictOf();
  if (v !== 'verdict-correct') { await shot('fail'); fail(`${tag} graded ${v}`); }
  await click('continue');
}
async function playLesson(lesson) {
  await drainWarmups(lesson.id);
  for (const [ei, ex] of lesson.exercises.entries()) {
    try { await playExercise(lesson, ei, ex); }
    catch (e) { await shot('fail'); console.log('FAIL', `${lesson.id}#${ei} ${ex.kind}`, e.message.split('\n')[0]); await b.close(); server.close(); process.exit(1); }
  }
  // A warm-up answered wrong comes back at the end of the lesson.
  for (let i = 0; i < 40 && !(await visible('complete-continue')) && !(await visible('complete-checkpoint-title')); i++) {
    if (await visible('warmup-chip')) await solveWarmupSlot(lesson.id); else await pause(300);
  }
  playedExercises.push(...lesson.exercises);
}

// ---- Lesson Complete ----------------------------------------------------------------------------------------------
const levelUps = new Set();
const completed = {};
async function readComplete(lessonId) {
  await p.locator(sel('complete-continue')).first().waitFor({ timeout: 10000 });
  await pause(1300); // the primary action is armed one second after the screen appears
  const xp = digits(await p.getByTestId('complete-xp').innerText());
  const strengthened = (await visible('complete-strengthened')) ? digits(await p.getByTestId('complete-strengthened').innerText()) : undefined;
  const ups = await p.evaluate(() => [...document.querySelectorAll('[data-testid^="level-up-"]')]
    .map((el) => el.getAttribute('data-testid')).filter((t) => t !== 'level-up-chips').map((t) => t.slice('level-up-'.length)));
  ups.forEach((s) => levelUps.add(`${s}@${lessonId}`));
  completed[lessonId] = { xp, strengthened, ups };
  await shot('complete-' + lessonId);
  if (!(xp > 0)) fail(`${lessonId}: Lesson Complete shows ${xp} XP`);
  if (strengthened === undefined) fail(`${lessonId}: Lesson Complete has no "מילים שהתחזקו" stat`);
  await click('complete-continue'); await pause(800);
}
async function openRow(id) {
  const close = p.locator(sel('whats-new-close')).first();
  if (await close.count()) await close.click({ timeout: 2000 }).catch(() => {});
  await p.locator(sel('lesson-row-' + id)).first().click({ timeout: 8000 }); await pause(1000);
}

// ---- Settings helpers ---------------------------------------------------------------------------------------------
// A SegmentedRow option has no aria state on the web: the selected one is drawn with the primary colour border.
const PRIMARY = 'rgb(11, 122, 138)'; // light theme (Playwright's default colour scheme)
const selected = async (id) => (await p.locator(sel(id)).first().evaluate((el) => getComputedStyle(el).borderTopColor)) === PRIMARY;
const toggleMic = async () => { await p.locator(`[data-testid="settings-mic"]:visible input, [data-testid="settings-mic"]:visible`).first().click({ force: true }); await pause(500); };

// ==== the scenario ===================================================================================================
const t0 = Date.now();
await p.goto(base); await pause(2500);
await p.getByTestId('name-input').fill('בן'); await click('onb-next');
await click('gender-' + G); await click('onb-next');
await click('start-letters'); await click('onb-next');
await click('goal-10'); await click('onb-next'); await pause(1500);

let lessonNo = 0;
for (const unit of units) {
  for (const lesson of unit.lessonsData) {
    // Moving the clock two days on makes every word learned so far due: the second lesson must open with a warm-up. The
    // first lesson's words also get a stability of 30 days so their transliteration fades (setting on auto).
    if (lessonNo === 1) {
      const ids = course.units[0].lessonsData[0].newItems;
      await p.evaluate((ids) => {
        const cards = JSON.parse(localStorage.getItem('arabic.cards') || '{}');
        for (const id of ids) if (cards[id]) cards[id].stability = 30;
        localStorage.setItem('arabic.cards', JSON.stringify(cards));
      }, ids);
      await p.reload(); await pause(2500);
      await setClock(T0 + 2 * 86400000);
      await pause(300);
    }
    if (lessonNo++ > 0) await openRow(lesson.id);
    await playLesson(lesson);
    await readComplete(lesson.id);
    if (lessonNo === 1 && warmupSlots[lesson.id]) fail('the first lesson of the course opened with a warm-up');
  }
  if (unit.checkpoint) {
    const last = unit === units[units.length - 1];
    if (last) { // mic off: the speaking checkpoint cannot be assessed
      await click('tab-profile'); await pause(800);
      await p.locator(sel('settings-mic')).first().scrollIntoViewIfNeeded();
      await toggleMic();
      await click('tab-learn'); await pause(800);
    }
    await openRow('checkpoint-' + unit.id);
    await p.locator(sel('checkpoint-start')).first().waitFor({ timeout: 8000 });
    await click('checkpoint-start'); await pause(500);
    if (last) {
      await p.locator(sel('complete-checkpoint-title')).first().waitFor({ timeout: 10000 });
      if (!(await visible('complete-checkpoint-unassessed'))) fail(`${unit.id} checkpoint with the mic off is not shown as unassessed`);
      if (await visible('complete-score')) fail(`${unit.id} unassessed checkpoint shows a score`);
      await shot('checkpoint-unassessed-' + unit.id);
    } else {
      await playLesson(checkpointLesson(unit));
      await p.locator(sel('complete-checkpoint-title')).first().waitFor({ timeout: 10000 });
      await pause(1300);
      if (await visible('complete-checkpoint-failed')) fail(`${unit.id} checkpoint answered right did not pass`);
      const score = (await visible('complete-score')) ? await p.getByTestId('complete-score').innerText() : 'none';
      if (!/100/.test(score)) fail(`${unit.id} checkpoint score is ${score}, expected 100%`);
      await shot('checkpoint-' + unit.id);
    }
    await click('complete-continue'); await pause(800);
  }
}

// ---- Settings: the challenge row ----------------------------------------------------------------------------------
await click('tab-profile'); await pause(800);
await p.locator(sel('settings-challenge-gentle')).first().scrollIntoViewIfNeeded();
if (!(await selected('settings-challenge-adaptive'))) fail('challenge level is not "מותאמת" by default');
await click('settings-challenge-gentle');
if (!(await selected('settings-challenge-gentle'))) fail('"עדינה" was not selected');
await pause(500);
await p.reload(); await pause(2500);
await click('tab-profile'); await pause(800);
await p.locator(sel('settings-challenge-gentle')).first().scrollIntoViewIfNeeded();
if (!(await selected('settings-challenge-gentle'))) fail('"עדינה" did not survive a reload');
await shot('profile-challenge');
await b.close(); server.close();

// ---- what the run has to have shown -------------------------------------------------------------------------------
const firstId = units[0].lessonsData[0].id;
const secondId = units[0].lessonsData[1].id;
if ((warmupSlots[secondId] ?? 0) < 1) fail(`${secondId} (every word due) opened without a warm-up`);
if ((warmupSlots[secondId] ?? 0) > 3 + wrongWarmups) fail(`${secondId} had ${warmupSlots[secondId]} warm-up showings (up to 3, plus one more per wrong answer)`);
if (revealSeen === 0) fail('no transliteration was hidden behind "הצג תעתיק" although the words had a stability of 30 days');
if (levelUps.size === 0) fail('no challenge level went up while everything was answered right');
if (transformed.length === 0) fail('no exercise came back as a typing exercise at a higher challenge level');
if (errs.length) fail('console errors: ' + JSON.stringify(errs.slice(0, 6)));
console.log(`warm-up showings: ${JSON.stringify(warmupSlots)} (wrong: ${wrongWarmups})`);
console.log(`challenge level-ups: ${[...levelUps].join(', ') || 'none'}`);
console.log(`re-presented as typing: ${transformed.length} (${transformed.slice(0, 4).join('; ')})`);
console.log(`lessons: ${Object.entries(completed).map(([id, c]) => `${id} +${c.xp}XP/${c.strengthened}w`).join(' ')}`);
if (problems.length) { console.log(`${problems.length} problem(s)`); process.exit(1); }
console.log(`Challenge flow played end to end (${units.map((u) => u.id).join(',')}, address ${G}, ${Math.round((Date.now() - t0) / 1000)}s)`);
