// Web e2e and screenshots of the deep lesson (ADR 0026): plays U01-U02 by URL to reach U03, then opens "שיעור מעמיק"
// from Today, picks 20 minutes, and plays its chapters answering everything right: every beat (scene, guess, insight with
// "לא הבנתי"), the exercises, the check, the minute of recall, and the end screen. Asserts that both chapters completed
// their lessons on the path. Screenshots of each beat go to e2e-shots/deep-*.png.
// Usage: E2E_NO_ACCOUNTS=1 pnpm --filter @app/mobile export:web && node e2e/deep.web.mjs  (G=f, SCHEME=dark). U03's chapters are
// drafts (ADR 0026 §8), shown only by the E2E_NO_ACCOUNTS build: export with `-- --clear` the first time (expo.extra).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkpointLessonOf, collectErrors, createHarness, loadCourse, serveDist } from './lib/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const { server, base } = serveDist(here);
const shotsDir = path.resolve(here, '../e2e-shots'); fs.mkdirSync(shotsDir, { recursive: true });
const course = loadCourse(here);
const G = process.env.G || 'm';
const scheme = process.env.SCHEME === 'dark' ? 'dark' : 'light';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 393, height: 852 }, colorScheme: scheme });
await p.addInitScript(() => { window.__E2E_PLAIN__ = true; });
const errs = collectErrors(p);
const die = async (code) => { await b.close(); server.close(); process.exit(code); };
const h = createHarness({ page: p, course, G, shotsDir, shotPrefix: `deep-${scheme}`, die });
const { click, pause, shot, visible } = h;
// The harness picks a fill_gap option by its text, which the vowel marks can make ambiguous; the plain run keeps the authored order.
async function play(lesson, i, ex) {
  if (ex.kind !== 'fill_gap') return h.playExercise(lesson, i, ex);
  await click('option-' + ex.answer); await click('check'); await pause(400); await click('continue');
}
async function playLesson(lesson) {
  for (const [i, ex] of lesson.exercises.entries()) {
    try { await play(lesson, i, ex); } catch (e) { await shot('fail'); console.log('FAIL', `${lesson.id}#${i} ${ex.kind}`, e.message.split('\n')[0]); await die(1); }
  }
}

await p.goto(base); await pause(1500);
await h.onboard();
for (const unit of course.units.filter((u) => u.id === 'u01' || u.id === 'u02')) {
  for (const lesson of unit.lessonsData) {
    await p.goto(base + 'lesson/' + lesson.id); await pause(2000);
    await playLesson(lesson);
    await h.readComplete(lesson.id);
  }
  await p.goto(base + 'checkpoint/' + unit.id); await pause(2000);
  await click('checkpoint-start'); await pause(500);
  await playLesson(checkpointLessonOf(unit));
  await p.locator('[data-testid="complete-checkpoint-title"]:visible').first().waitFor({ timeout: 8000 });
  await pause(1200); await h.throughStories(); await click('complete-continue'); await pause(800);
  await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
}

// Today: the card, under the Continue card.
await p.goto(base + 'learn'); await pause(2500);
await p.getByTestId('deep-card').scrollIntoViewIfNeeded();
await pause(400); await shot('today');
await click('deep-card-20'); await pause(800);
await shot('choose');
await click('deep-start'); await pause(1000);

const u03 = course.units.find((u) => u.id === 'u03');
const chapters = [];
for (const m of [20]) {
  let total = 0;
  for (const ch of u03.deepChapters) { if (chapters.length && total + ch.minutes > m * 1.1) break; chapters.push(ch); total += ch.minutes; }
}
const shots = new Set();
for (const [ci, ch] of chapters.entries()) {
  // The chapter as `buildChapterLesson` lays it out: beats in place, then the check.
  const items = [...ch.steps.filter((st) => !(st.kind === 'insight' && st.for)), ...ch.check.map((exercise) => ({ kind: 'exercise', exercise, check: true }))];
  const lesson = { id: 'deep.' + ch.id, exercises: items.map((s) => s.exercise ?? { kind: 'tip_card' }) };
  for (const [i, st] of items.entries()) {
    const tag = st.kind === 'exercise' ? (st.check ? 'check' : st.exercise.kind) : st.kind === 'insight' ? `insight-${st.move}` : st.kind;
    const first = !shots.has(tag); shots.add(tag);
    try {
      if (st.kind === 'scene') { await p.getByTestId('deep-scene').waitFor({ timeout: 8000 }); if (first) await shot('scene'); await click('deep-continue'); continue; }
      if (st.kind === 'predict') {
        await click('deep-option-' + st.answer); if (first) await shot('predict');
        await click('deep-continue'); await pause(300); if (first) await shot('predict-reveal');
        await click('deep-continue'); continue;
      }
      if (st.kind === 'insight') {
        await p.getByTestId('deep-insight').waitFor({ timeout: 8000 });
        if (first) await shot(tag);
        if (st.simplerHe && (await visible('deep-not-understood'))) { await click('deep-not-understood'); if (!shots.has('simpler')) { shots.add('simpler'); await shot('simpler'); } }
        await click('deep-continue'); continue;
      }
      if (st.check && first) { await pause(300); await shot('check'); }
      await play(lesson, i, st.exercise);
    } catch (e) { await shot('fail'); console.log('FAIL', `${ch.id}#${i} ${tag}`, e.message.split('\n')[0]); await die(1); }
  }
  if (ci + 1 < chapters.length) {
    await p.getByTestId('deep-between').waitFor({ timeout: 10000 });
    await click('deep-recall'); await pause(300); await shot('between');
    await click('deep-next-chapter'); await pause(1000);
  }
}
await p.getByTestId('deep-end').waitFor({ timeout: 10000 }); await pause(800);
await shot('end');
for (const ch of chapters) {
  const tag = await p.getByTestId(`deep-end-${ch.covers}`).innerText();
  if (!tag.includes('הושלם במסלול')) h.fail(`${ch.covers} not completed: ${tag}`);
}
await click('deep-to-path'); await pause(1500);
await shot('path-after');
await b.close(); server.close();
const pageErrs = errs.filter((e) => !/NotAllowedError: play\(\) failed/.test(e));
if (pageErrs.length) { console.log('console errors:', pageErrs.slice(0, 8)); process.exit(1); }
if (h.problems.length) process.exit(1);
console.log(`deep lesson played: ${chapters.map((c) => c.id).join(', ')} (address ${G}, ${scheme})`);
