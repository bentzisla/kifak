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
// produce (self-check only), so it is not played here. The answering helpers are shared with testout.web.mjs (./lib/harness.mjs).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkpointLessonOf, collectErrors, createHarness, loadCourse, serveDist, unitsFromEnv } from './lib/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { server, base } = serveDist(here);
const shotsDir = path.resolve(here, '../e2e-shots'); fs.mkdirSync(shotsDir, { recursive: true });
const course = loadCourse(here);
const G = process.env.G || 'm';
const units = unitsFromEnv(course, 'u01,u02');

const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 400, height: 860 } });
const errs = collectErrors(p);
const die = async (code) => { await b.close(); server.close(); process.exit(code); };
const h = createHarness({ page: p, course, G, shotsDir, shotPrefix: 'challenge', die });
const { fail, pause, shot, sel, visible, click, openRow, state } = h;

// Time stands still, so a word is due only when the script moves the clock (a card made now is due in 10 minutes).
const T0 = new Date('2026-11-02T09:00:00Z').getTime();
let clockNow = T0;
const setClock = async (ms) => { clockNow = ms; await p.clock.setFixedTime(clockNow); };
await setClock(T0);

// ---- Settings helpers ---------------------------------------------------------------------------------------------
// A SegmentedRow option is a radio (`SegmentedControl`): the selected one carries aria-checked, independent of its colours.
const selected = async (id) =>
  (await p.locator(sel(id)).first().evaluate((el) => el.getAttribute('aria-checked') === 'true' || el.getAttribute('aria-selected') === 'true'));
// Settings live on their own screen behind the gear on Profile (UI redesign R6).
const openSettings = async () => { await click('tab-profile'); await pause(800); await click('profile-settings'); await p.locator(sel('app-settings-screen')).first().waitFor({ timeout: 8000 }); await pause(500); };
const closeSettings = async () => { await click('app-settings-back'); await pause(800); };
const toggleMic = async () => { await p.locator(`[data-testid="settings-mic"]:visible input, [data-testid="settings-mic"]:visible`).first().click({ force: true }); await pause(500); };

// ==== the scenario ===================================================================================================
const t0 = Date.now();
await p.goto(base); await pause(2500);
await h.onboard();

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
    await h.playLesson(lesson);
    await h.readComplete(lesson.id);
    if (lessonNo === 1 && state.warmupSlots[lesson.id]) fail('the first lesson of the course opened with a warm-up');
  }
  if (unit.checkpoint) {
    const last = unit === units[units.length - 1];
    if (last) { // mic off: the speaking checkpoint cannot be assessed
      await openSettings();
      await p.locator(sel('settings-mic')).first().scrollIntoViewIfNeeded();
      await toggleMic();
      await closeSettings();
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
      await pause(1300); // "סיום" ignores taps for the first second of the screen
    } else {
      await h.playLesson(checkpointLessonOf(unit));
      await p.locator(sel('complete-checkpoint-title')).first().waitFor({ timeout: 10000 });
      await pause(1300);
      if (await visible('complete-checkpoint-failed')) fail(`${unit.id} checkpoint answered right did not pass`);
      const score = (await visible('complete-score')) ? await p.getByTestId('complete-score').innerText() : 'none';
      if (!/100/.test(score)) fail(`${unit.id} checkpoint score is ${score}, expected 100%`);
      await shot('checkpoint-' + unit.id);
    }
    await h.throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
  }
}

// ---- Settings: the challenge row ----------------------------------------------------------------------------------
await openSettings();
// The challenge level is a row of its own that opens its own screen (the 2026-11 mockup's "רמת אתגר").
await p.locator(sel('settings-challenge-row')).first().scrollIntoViewIfNeeded();
await click('settings-challenge-row');
if (!(await selected('settings-challenge-adaptive'))) fail('challenge level is not "מותאמת" by default');
await click('settings-challenge-gentle');
if (!(await selected('settings-challenge-gentle'))) fail('"עדינה" was not selected');
await pause(500);
await click('challenge-back'); await pause(800);
await closeSettings();
await p.reload(); await pause(2500);
await openSettings();
await p.locator(sel('settings-challenge-row')).first().scrollIntoViewIfNeeded();
if (!(await p.getByTestId('settings-challenge-row').innerText()).includes('עדינה')) fail('"עדינה" did not survive a reload');
await click('settings-challenge-row');
await shot('profile-challenge');
await b.close(); server.close();

// ---- what the run has to have shown -------------------------------------------------------------------------------
const secondId = units[0].lessonsData[1].id;
const { warmupSlots, wrongWarmups, levelUps, transformed, completed, revealSeen } = state;
if ((warmupSlots[secondId] ?? 0) < 1) fail(`${secondId} (every word due) opened without a warm-up`);
if ((warmupSlots[secondId] ?? 0) > 3 + wrongWarmups) fail(`${secondId} had ${warmupSlots[secondId]} warm-up showings (up to 3, plus one more per wrong answer)`);
if (revealSeen === 0) fail('no transliteration was hidden behind "הצג תעתיק" although the words had a stability of 30 days');
if (levelUps.size === 0) fail('no challenge level went up while everything was answered right');
if (transformed.length === 0) fail('no exercise came back as a typing exercise at a higher challenge level');
if (errs.length) fail('console errors: ' + JSON.stringify(errs.slice(0, 6)));
console.log(`warm-up showings: ${JSON.stringify(warmupSlots)} (wrong: ${wrongWarmups})`);
console.log(`challenge level-ups: ${[...levelUps].join(', ') || 'none'}`);
console.log(`re-presented as typing: ${transformed.length} (${transformed.join('; ')})`);
console.log(`lessons: ${Object.entries(completed).map(([id, c]) => `${id} +${c.xp}XP/${c.strengthened}w`).join(' ')}`);
if (h.problems.length) { console.log(`${h.problems.length} problem(s)`); process.exit(1); }
console.log(`Challenge flow played end to end (${units.map((u) => u.id).join(',')}, address ${G}, ${Math.round((Date.now() - t0) / 1000)}s)`);
