// Web e2e of the "jump ahead" offer (ADR 0008 §6) in the REAL lesson flow (no window.__E2E_PLAIN__): plays the course from
// the start, answering everything right, until two lessons in a row make the offer, then takes it and asserts:
//  - the offer card ("היחידה הזאת נראית קלה") shows on Lesson Complete exactly after the lesson the authored course
//    predicts (the first pair of consecutive lessons of a unit whose graded exercises are >= 50% production) and on no
//    lesson before it; its "סיום" button stays;
//  - "לקפוץ קדימה" opens the unit's checkpoint as a test-out (note on the intro); passing it shows "עברת!" with the number
//    of lessons marked completed, and the stored lesson runs are cleared;
//  - on Learn the skipped lesson rows (and the checkpoint) say "הושלם", the unit counts all its steps, and "המשך" opens the
//    first lesson of the NEXT unit;
//  - the unit-test route renders a test (smoke) and an unknown unit goes back to the app.
// The clock stands still, so no word is ever due and no lesson opens with a warm-up: the numbers of a lesson are those of its
// authored exercises, which is what the script predicts from course.json. The first such pair in the shipped course is
// u04.l2 + u04.l3, so the default is u01-u04 (E2E_UNITS to change; they must start at u01). The unit test itself (a unit
// with no checkpoint, from u09) is covered by the data tests; its draw cannot be answered from course.json by this script.
// Usage: pnpm --filter @app/mobile export:web && pnpm --filter @app/mobile e2e:testout  (G=f for feminine address,
// CHROMIUM_PATH for the browser).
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
const units = unitsFromEnv(course, 'u01,u02,u03,u04');

// ---- what the authored course predicts -------------------------------------------------------------------------------
// Mirrors core's `skillOf` and `lessonRunOf`: one graded entry per exercise of a graded kind and per user line of a
// dialogue; production = tile_build, type_ar, type_translit (and tile_build lines). A qualifying run is >= 95% right with
// >= 50% production (always 100% here: everything is answered right).
const SKILL = { read_select: 'r', translate_select: 'r', match_pairs: 'r', what_would_you_say: 'r', fill_gap: 'r', tile_build_he: 'r', tile_build: 'p', type_ar: 'p', type_translit: 'p', listen_select: 'l', listen_type: 'l', speak: 's', speak_respond: 's' };
const LINE_SKILL = { speak: 's', select: 'r', tile_build: 'p', say: 'p' }; // a `say` line counts as production (ADR 0021 §3)
function authoredRun(lesson) {
  let graded = 0; let production = 0;
  for (const ex of lesson.exercises) {
    if (ex.kind === 'dialogue') {
      for (const line of ex.lines) if (line.userTask) { graded++; if (LINE_SKILL[line.userTask] === 'p') production++; }
    } else if (SKILL[ex.kind]) { graded++; if (SKILL[ex.kind] === 'p') production++; }
  }
  return { graded, production, share: graded ? production / graded : 0 };
}
const qualifies = (r) => r.graded > 0 && r.share >= 0.5;

let expected; // the lesson whose Lesson Complete must show the offer
console.log('authored lessons (graded, production, share):');
for (const unit of units) {
  const runs = unit.lessonsData.map(authoredRun);
  console.log(`  ${unit.id}: ${unit.lessonsData.map((l, i) => `${l.id.split('.')[1]} ${runs[i].graded}/${runs[i].production}/${runs[i].share.toFixed(2)}`).join('  ')}`);
  // The first lesson (not the first of its unit) that makes a qualifying pair with the lesson before it.
  if (!expected) {
    const i = runs.findIndex((r, k) => k > 0 && qualifies(runs[k - 1]) && qualifies(r));
    if (i > 0) expected = { unit, index: i };
  }
}
if (!expected) {
  console.log(`NO OFFER CAN APPEAR in ${units.map((u) => u.id).join(',')}: no two consecutive lessons of a unit both have >= 50% production exercises (see the table above), so the offer is never made. Extend E2E_UNITS, or check the lesson content.`);
  server.close();
  process.exit(1);
}
const { unit: offerUnit, index: offerIndex } = expected;
const offerLesson = offerUnit.lessonsData[offerIndex];
const skipped = offerUnit.lessonsData.slice(offerIndex + 1);
if (skipped.length === 0) {
  console.log(`the predicted offer is after the LAST lesson of ${offerUnit.id}: nothing would be skipped, so no offer is made. Pick other units.`);
  server.close();
  process.exit(1);
}
const target = offerUnit.checkpoint ? 'checkpoint' : 'unittest';
console.log(`predicted: the offer appears after ${offerLesson.id} (${target}), skipping ${skipped.map((l) => l.id).join(', ')}`);
if (target !== 'checkpoint') {
  console.log(`${offerUnit.id} has no checkpoint, so the target is its unit test, which this script cannot answer from course.json. Use the units before it.`);
  server.close();
  process.exit(1);
}

// ---- the browser ----------------------------------------------------------------------------------------------------
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 400, height: 860 } });
const errs = collectErrors(p);
const die = async (code) => { await b.close(); server.close(); process.exit(code); };
const h = createHarness({ page: p, course, G, shotsDir, shotPrefix: 'testout', die });
const { fail, pause, shot, sel, visible, click, openRow } = h;

// Time stands still: nothing is ever due, so there is no warm-up (see the header).
await p.clock.setFixedTime(new Date('2026-11-02T09:00:00Z').getTime());

/** The stored lesson runs of the primary store (the web repo keeps a kv value as a JSON string of JSON). */
const storedRuns = () => p.evaluate(() => {
  try {
    const raw = localStorage.getItem('arabic.kv.testout_runs');
    return raw === null ? [] : JSON.parse(JSON.parse(raw));
  } catch { return null; }
});
const runLine = (r) => `${r.lessonId} accuracy ${Math.round(r.accuracy * 100)}% graded ${r.graded} production ${r.productionGraded} (${r.graded ? Math.round((100 * r.productionGraded) / r.graded) : 0}%)`;
const text = (id) => p.locator(sel(id)).first().innerText();

const t0 = Date.now();
await p.goto(base); await pause(2500);
await h.onboard();

// ==== play until the offer ============================================================================================
let made = false;
let lessonNo = 0;
outer: for (const unit of units) {
  for (const lesson of unit.lessonsData) {
    if (lessonNo++ > 0) await openRow(lesson.id);
    await h.playLesson(lesson);
    await h.readComplete(lesson.id, { proceed: false });
    const runs = await storedRuns();
    const mine = runs?.[runs.length - 1];
    const authored = authoredRun(lesson);
    console.log(`  ${mine ? runLine(mine) : `${lesson.id}: no stored run (${JSON.stringify(runs)})`}  | authored ${authored.graded}/${authored.production}`);
    if (!mine || mine.lessonId !== lesson.id) fail(`${lesson.id}: the lesson run was not stored (${JSON.stringify(runs)})`);
    else if (mine.graded !== authored.graded || mine.productionGraded !== authored.production) {
      fail(`${lesson.id}: stored run ${mine.graded}/${mine.productionGraded} differs from the authored ${authored.graded}/${authored.production}`);
    }
    const isOfferLesson = lesson.id === offerLesson.id;
    if (isOfferLesson) await p.locator(sel('testout-offer')).first().waitFor({ timeout: 4000 }).catch(() => {});
    made = await visible('testout-offer');
    if (made && !isOfferLesson) {
      await shot('offer-too-early-' + lesson.id);
      fail(`the offer appeared after ${lesson.id}, which the authored course does not predict (runs: ${(runs ?? []).map(runLine).join(' ; ')})`);
    }
    if (isOfferLesson) break outer;
    await h.throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
    if (unit.checkpoint && lesson === unit.lessonsData[unit.lessonsData.length - 1]) {
      await openRow('checkpoint-' + unit.id);
      await p.locator(sel('checkpoint-start')).first().waitFor({ timeout: 8000 });
      if (await visible('checkpoint-testout-note')) fail(`${unit.id}: a plain checkpoint shows the test-out note`);
      await click('checkpoint-start'); await pause(500);
      await h.playLesson(checkpointLessonOf(unit));
      await p.locator(sel('complete-checkpoint-title')).first().waitFor({ timeout: 10000 });
      if (await visible('testout-offer')) fail(`${unit.id}: the offer shows on a checkpoint result`);
      await pause(1300); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
    }
  }
}

if (!made) {
  const runs = await storedRuns();
  console.log(`NO OFFER after ${offerLesson.id}, where the authored course predicts one. Stored runs: ${(runs ?? []).map(runLine).join(' ; ') || 'none'}`);
  await shot('no-offer');
  await die(1);
}

// ==== the offer card ===================================================================================================
const offerBody = await text('testout-offer-body');
if (!/אפשר לקפוץ קדימה/.test(offerBody) || !/לנקודת הביקורת של היחידה/.test(offerBody) || !/מסומנים כהושלמו/.test(offerBody)) fail(`the offer card says: ${offerBody}`);
if (!/היחידה הזאת נראית קלה/.test(await text('testout-offer'))) fail('the offer card has no title');
if (!(await visible('complete-continue'))) fail('"סיום" is not there next to the offer');
await shot('offer');
console.log(`offer shown after ${offerLesson.id}: ${offerBody}`);

// ==== take it: the checkpoint as a test-out ============================================================================
await click('testout-accept');
await p.locator(sel('checkpoint-start')).first().waitFor({ timeout: 8000 });
if (!(await visible('checkpoint-testout-note'))) fail('the checkpoint opened by the offer does not say that passing completes the unit');
await shot('checkpoint-intro');
await click('checkpoint-start'); await pause(500);
await h.playLesson(checkpointLessonOf(offerUnit));
await p.locator(sel('testout-passed')).first().waitFor({ timeout: 12000 }).catch(async () => { await shot('not-passed'); });
if (!(await visible('testout-passed'))) { console.log('the result screen does not say passed; it shows:', (await p.locator('body').innerText()).slice(0, 300).replace(/\n/g, ' | ')); await die(1); }
await pause(1300);
const passed = await text('testout-passed');
const expectedLine = skipped.length === 1 ? 'שיעור אחד סומן כהושלם' : `${skipped.length} שיעורים סומנו כהושלמו`;
if (!/עברת/.test(passed)) fail(`the result says: ${passed}`);
if (!passed.includes(expectedLine)) fail(`the result says "${passed.replace(/\n/g, ' ')}", expected "${expectedLine}"`);
const score = (await visible('complete-score')) ? await text('complete-score') : 'none';
if (!/100/.test(score)) fail(`the test-out checkpoint score is ${score}, expected 100%`);
if (await visible('testout-offer')) fail('the offer shows on the test-out result');
if ((await storedRuns())?.length !== 0) fail(`the stored lesson runs were not cleared: ${JSON.stringify(await storedRuns())}`);
await shot('passed');
console.log(`test-out passed: ${passed.replace(/\n/g, ' ')}`);

// ==== Learn: the skipped rows are done, Continue goes past them ==========================================================
await click('complete-continue'); await pause(1200); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
const close = p.locator(sel('whats-new-close')).first();
if (await close.count()) await close.click({ timeout: 2000 }).catch(() => {});
await click('tab-path'); await pause(800); // the rows are on the path tab since the 2026-11 redesign
const header = p.locator(sel('unit-header-' + offerUnit.id)).first();
if (!(await visible('lesson-row-' + skipped[0].id))) { await header.click({ timeout: 8000 }); await pause(600); } // a finished unit is folded
const steps = offerUnit.lessonsData.length + (offerUnit.checkpoint ? 1 : 0);
if (!new RegExp(`${steps}/${steps}`).test(await header.innerText())) fail(`${offerUnit.id} does not count all its steps done: ${(await header.innerText()).replace(/\n/g, ' | ')}`);
for (const l of [...skipped, ...(offerUnit.checkpoint ? [{ id: 'checkpoint-' + offerUnit.id }] : [])]) {
  const row = await p.locator(sel('lesson-row-' + l.id)).first().innerText().catch(() => '(no row)');
  if (!/הושלם/.test(row)) fail(`row ${l.id} is not done: ${row.replace(/\n/g, ' | ')}`);
}
const rowText = await p.locator(sel('lesson-row-' + skipped[0].id)).first().innerText();
console.log(`Learn: ${skipped[0].id} -> ${rowText.replace(/\n/g, ' | ')}`);
await shot('learn-after');

const nextUnit = course.units[course.units.indexOf(offerUnit) + 1];
await click('tab-learn'); await pause(600); // Continue is on Today
await click('continue-path'); await pause(1500);
const url = p.url();
if (!url.includes(`/lesson/${nextUnit.lessonsData[0].id}`)) fail(`Continue opened ${url}, expected the first lesson of ${nextUnit.id} (${nextUnit.lessonsData[0].id})`);
console.log(`Continue -> ${url.replace(base, '/')}`);

// ==== the unit-test route (smoke) ======================================================================================
await p.goto(base + `unit-test/${nextUnit.id}`); await pause(2500);
// The intro first (the mockup's "מבחן יחידה"), then the test.
await p.locator(sel('unit-test-start')).first().waitFor({ timeout: 8000 })
  .catch(async () => { await shot('unit-test-intro-missing'); fail('/unit-test did not open on its intro'); });
await click('unit-test-start'); await pause(1500);
await p.locator(['continue', 'option-0', 'pair-ar-0', 'self-ok', 'show-answer', 'typing-input', 'tile-0'].map(sel).join(', ')).first().waitFor({ timeout: 12000 })
  .catch(async () => { await shot('unit-test-missing'); fail(`/unit-test/${nextUnit.id} did not show a test`); });
if (await visible('warmup-chip')) fail('the unit test opened with a warm-up');
if (await visible('testout-offer')) fail('the offer shows inside a unit test');
await shot('unit-test');
await p.goto(base + 'unit-test/u99'); await pause(2500);
if (!(await visible('tab-learn'))) { await shot('unit-test-unknown'); fail('an unknown unit test did not go back to the app'); }

await b.close(); server.close();
if (errs.length) fail('console errors: ' + JSON.stringify(errs.slice(0, 6)));
if (h.problems.length) { console.log(`${h.problems.length} problem(s)`); process.exit(1); }
console.log(`Test-out played end to end (${units.map((u) => u.id).join(',')}, offer after ${offerLesson.id}, skipped ${skipped.length}, address ${G}, ${Math.round((Date.now() - t0) / 1000)}s)`);
