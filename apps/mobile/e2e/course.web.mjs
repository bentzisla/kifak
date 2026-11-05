// Web smoke test: onboarding, then plays every lesson and checkpoint of every unit with the authored answers and
// expects every exercise to grade correct. Usage: pnpm --filter @app/mobile e2e:web  (G=f for feminine address).
// E2E_UNITS=u01,u02 plays only those units and their checkpoints. A prefix of the course is played along the Learn path;
// any other set (e2e/run.mjs passes the units a branch changed) is opened by URL, lesson by lesson and then
// /checkpoint/<unit>, since the path is linear and a unit cannot be opened from Learn before the ones in front of it. The challenge engine's warm-ups and transforms would break
// "answer by the authored list", so the page runs with window.__E2E_PLAIN__ (features/lesson/e2e.ts); the real flow
// without the flag is what challenge.web.mjs plays.
import { chromium } from 'playwright';
import { isNarration, playNarration, playStory } from './lib/story.mjs';
import { checkpointLessonOf } from './lib/harness.mjs';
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
const shotsDir = process.env.SHOTS_DIR ? path.resolve(process.env.SHOTS_DIR) : path.resolve(here, '../e2e-shots'); fs.mkdirSync(shotsDir, { recursive: true });
const course = JSON.parse(fs.readFileSync(path.resolve(here, '../../../generated/content/course.json'), 'utf8'));
const checkpointLesson = checkpointLessonOf; // speak turns with a hintHe play as say lines (ADR 0021 §4)
const G = process.env.G || 'm';
const only = (process.env.E2E_UNITS || '').split(',').map((x) => x.trim()).filter(Boolean);
const units = only.length ? course.units.filter((u) => only.includes(u.id)) : course.units;
const unknownUnits = only.filter((id) => !course.units.some((u) => u.id === id));
if (unknownUnits.length) {
  console.log(`E2E_UNITS names unknown units: ${unknownUnits.join(',')} (the course has ${course.units[0].id}-${course.units.at(-1).id})`);
  process.exit(2);
}
// Section 0 (sounds) is off the Learn path: its lessons are opened from Practice, so the run plays them by URL after the path.
const pathUnits = units.filter((u) => u.section !== 0);
const soundUnits = units.filter((u) => u.section === 0);
const byUrl = pathUnits.some((u, i) => u.id !== course.units.filter((c) => c.section !== 0)[i].id);
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
// SCHEME=dark plays the course in dark mode; SHOT_KINDS=intro_card,speak,… shoots the first exercise of each listed kind (UI review).
const p = await b.newPage({ viewport: { width: 400, height: 860 }, colorScheme: process.env.SCHEME === 'dark' ? 'dark' : 'light' });
const shotKinds = new Set((process.env.SHOT_KINDS || '').split(',').map((x) => x.trim()).filter(Boolean));
const shotTurns = new Set(shotKinds.has('dialogue') ? ['speak', 'select', 'tile_build', 'say'] : []);
await p.addInitScript(() => { window.__E2E_PLAIN__ = true; });
// A crashed or hung page would make the next evaluate/click wait forever: fail the run instead.
p.on('crash', async () => { console.log('FAIL the page crashed'); await shot('fail').catch(() => {}); process.exit(1); });
const errs = []; p.on('pageerror', e => { if (!/AbortError: The play\(\) request was interrupted/.test(String(e))) errs.push(String(e)); }); p.on('console', m => { if (m.type() === 'error' && !/AbortError: The play\(\) request was interrupted/.test(m.text())) errs.push(m.text()); });  // browser noise when a new clip replaces one that was still starting
let badVerdicts = 0;
const pause = (ms = 350) => p.waitForTimeout(ms);
const click = async (id) => { await p.locator(`[data-testid="${id}"]:visible`).first().click({ timeout: 8000 }); await pause(); };

/** A path lesson ends on story cards (LessonStories): "הבא" until the last one, where "סיום" is. */
const throughStories = async () => { for (let i = 0; i < 4 && (await p.locator('[data-testid="complete-next"]:visible').count()) > 0; i++) await click('complete-next'); };
// Dialogues are paced (one line at a time): tap "הבא" until the learner's control for this line shows up.
const awaitTask = async (line) => {
  // A `say` line (ADR 0021) offers "לא יודע/ת" before its attempt, spoken or typed.
  const id = line.userTask === "speak" ? "self-ok" : line.userTask === "select" ? "option-" + line.answer : line.userTask === "say" ? "dont-know" : "line-check";
  for (let i = 0; i < 60; i++) {
    if (await p.locator(`[data-testid="${id}"]:visible`).count()) break;
    const next = p.locator("[data-testid=\"dialogue-next\"]:visible").first();
    if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(250);
  }
  await pause(300);
};
const shot = (n) => p.screenshot({ path: `${shotsDir}/${n}.png` });
const rg = (t) => (t.byGender && t.byGender[G]) ? { ...t, ...t.byGender[G] } : t;
const strip = (s) => s.replace(/[\u064B-\u065F\u0670،؟?!.,]/g, '').trim();
async function tiles(text) {
  for (const tok of strip(text).split(/\s+/)) {
    let idx = null;
    for (let k = 0; k < 20 && !idx; k++) { if (k) await pause(300); idx = await p.evaluate((tok) => {
      for (const el of document.querySelectorAll('[data-testid^="tile-"]')) {
        const txt = (el.innerText.split('\n')[0] || '').replace(/[\u064B-\u065F\u0670،؟?!.,]/g, '').trim();
        if (txt === tok && el.getAttribute('aria-disabled') !== 'true') return el.getAttribute('data-testid');
      }
      return null;
    }, tok); }
    if (!idx) throw new Error('tile not found: ' + tok);
    await click(idx);
  }
}
await p.goto(base); await pause(2500);
await p.getByTestId('name-input').fill('בן'); await click('onb-next');
await click('gender-' + G); await click('onb-next');
await click('reading-good'); await click('onb-next');
await click('goal-10'); await click('onb-next'); await click('onb-skip-reminder'); await pause(1500);
let stepNo = 0;
let hintChecked = false;
let itemHintChecked = false;
// Open a step from the Learn map rather than "continue": once >= 10 items are due, Continue starts a review instead.
async function openRow(id) {
  const close = p.locator('[data-testid="whats-new-close"]:visible').first();
  if (await close.count()) await close.click({ timeout: 2000 }).catch(() => {});
  // The rows live on the path tab since the 2026-11 redesign.
  if (!(await p.locator(`[data-testid="lesson-row-${id}"]:visible`).count()) && (await p.locator('[data-testid="tab-path"]:visible').count())) {
    await p.locator('[data-testid="tab-path"]:visible').first().click(); await pause(600);
  }
  await p.locator(`[data-testid="lesson-row-${id}"]:visible`).first().click({ timeout: 8000 }); await pause(1000);
}
// Audio: every speaker button on screen must be served by a bundled clip (window.__audioTrace, see useArabicAudio).
const tapAll = async (selector) => {
  const l = p.locator(`${selector}:visible`);
  const n = Math.min(await l.count(), 6);
  for (let i = 0; i < n; i++) await l.nth(i).click({ timeout: 3000 }).catch(() => {});
};
const tapAudio = () => tapAll('[data-testid="audio"], [data-testid="native-audio"], [data-testid^="option-audio-"], [data-testid="example-audio"], [data-testid^="dialogue-replay-"]');
// A rewritten story (ADR 0014) and the exercises after it have no mp3 until tools/tts-azure has made them (`pnpm build-content`
// lists the missing clips): the Arabic of those lessons is not a failure here.
const strip0 = (t) => t.replace(/[ً-ٰٟ،؟?!.,\s]/g, '');
const arabicIn = (o) => (o && typeof o === 'object' ? [...(typeof o.ar === 'string' ? [strip0(o.ar)] : []), ...Object.values(o).flatMap(arabicIn)] : []);
const pendingStoryClips = new Set(course.units.flatMap((u) => u.lessonsData).filter((l) => l.exercises.some((e) => e.kind === 'story')).flatMap((l) => arabicIn(l.exercises)));
// A page load (lessons opened by URL) starts a new trace, so `harvest` adds up each page's before the next navigation.
const audio = { traced: 0, problems: [], players: 0 };
async function harvest() {
  const page = await Promise.race([
    p.evaluate(() => ({ trace: window.__audioTrace || [], players: window.__audioPlayers || 0 })),
    new Promise((_, reject) => setTimeout(() => reject(new Error('the page did not answer for 30 s')), 30000)),
  ]).catch(async (e) => { console.log('FAIL', e.message); await b.close(); server.close(); process.exit(1); });
  audio.traced += page.trace.length;
  audio.problems.push(...page.trace.filter((e) => e.via !== 'bundled' && !pendingStoryClips.has(strip0(e.text))));
  audio.players = Math.max(audio.players, page.players);
}
const gotoPage = async (url) => { await harvest(); await p.goto(url); await pause(2500); };
// Watchdog: an exercise that has not moved on for 5 minutes is a hang (each click has its own timeout), not a slow page.
const stall = { at: Date.now(), tag: 'onboarding' };
setInterval(() => {
  if (Date.now() - stall.at < 5 * 60_000) return;
  console.log('FAIL', stall.tag, 'did not move on for 5 minutes');
  process.exit(1);
}, 30_000).unref();
async function playLesson(lesson) {
  for (const [ei, ex] of lesson.exercises.entries()) {
    const tag = `${lesson.id}#${ei} ${ex.kind}`;
    stall.at = Date.now(); stall.tag = tag;
    try {
      await tapAudio();
      if (shotKinds.delete(ex.kind)) { await pause(600); await shot('kind-' + ex.kind); }
      switch (ex.kind) {
        case 'intro_card': case 'grammar_tip': case 'tip_card': await click('continue'); continue;
        case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say': case 'fill_gap':
          // ADR 0020: once per run, the listen_select hint shows the text of what was said, with the "רמז" cost line.
          if (ex.kind === 'listen_select' && !hintChecked && (await p.locator('[data-testid="listen-show-text"]:visible').count())) {
            await click('listen-show-text');
            await pause();
            if (!(await p.getByText('המילים יחזרו מוקדם יותר', { exact: false }).first().isVisible().catch(() => false))) {
              throw new Error('listen_select hint did not show the text');
            }
            hintChecked = true;
          }
          await click('option-' + ex.answer); await click('check'); break;
        case 'tile_build': {
          // ADR 0020 §5: once per run, a Hebrew prompt word gives its Arabic as a hint, keeps a mark, and the feedback lists it.
          let itemHint = false;
          const word = p.locator('[data-testid="gloss-word"]:visible').first();
          if (!itemHintChecked && (await word.count())) {
            await word.click({ timeout: 3000 });
            const reveal = p.locator('[data-testid="word-gloss-reveal"]:visible');
            if (await reveal.count()) {
              await reveal.first().click();
              await pause();
              if (!(await p.locator('[data-testid="word-gloss-hint-chip"]:visible').count())) throw new Error('production hint shows no "רמז" chip');
              await click('word-gloss-dismiss');
              itemHint = true;
            } else if (await p.locator('[data-testid="word-gloss-dismiss"]:visible').count()) await click('word-gloss-dismiss');
          }
          await tiles(rg(ex.answer).ar); await click('check');
          if (itemHint) {
            await pause();
            if (!(await p.locator('[data-testid="feedback-hints"]:visible').count())) throw new Error('feedback does not list the hint taken');
            itemHintChecked = true;
          }
          break;
        }
        case 'tile_build_he': await tiles(ex.answerHe); await click('check'); break;
        case 'type_translit': await p.getByTestId('typing-input').fill(ex.answers[0]); await pause(); await click('check'); break;
        case 'type_ar': case 'listen_type': {
          const ans = ex.kind === 'type_ar' && ex.answersByGender?.[G] ? ex.answersByGender[G][0] : ex.answers[0];
          const inp = p.getByTestId('typing-input');
          if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') { await click('mode-toggle'); }
          await p.getByTestId('typing-input').fill(ans); await pause(); await click('check'); break;
        }
        case 'match_pairs': for (let i = 0; i < ex.pairs.length; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); } break;
        case 'speak': case 'speak_respond': await click('self-ok'); break;
        case 'say_he_to_ar':
          // ADR 0017: with no mic on the web the answer is revealed ("הצג תשובה"), then judged by the learner ("אמרתי נכון"), as `speak` is.
          await click('show-answer'); await click('self-ok'); break;
        case 'story': await playStory({ p, ex, click, pause, tiles, rg, shot: (n) => shot(`${lesson.id}-${n}`) }); continue;
        case 'dialogue':
          if (isNarration(ex)) { await playNarration({ p }); continue; }
          for (const line of ex.lines) {
            if (!line.userTask) continue;
            await awaitTask(line);
            // UI review: the first turn of each kind, mid-conversation.
            if (shotTurns.delete(line.userTask)) { await pause(400); await shot('turn-' + line.userTask); }
            if (line.userTask === 'speak') await click('self-ok');
            else if (line.userTask === 'select') await click('option-' + line.answer);
            else if (line.userTask === 'say') {
              // ADR 0021: typed with speaking off (the Arabic), else no mic on the web: reveal, then "אמרתי נכון", as say_he_to_ar.
              if (await p.locator('[data-testid="line-say-typed"]:visible').count()) { const inp = p.getByTestId('typing-input'); if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') await click('mode-toggle'); await p.getByTestId('typing-input').fill(rg(line.text).ar); await pause(); await click('line-check'); }
              else { await click('show-answer'); await click('self-ok'); }
            }
            else { await tiles(rg(line.text).ar); await click('line-check'); }
          }
          // Character lines after the last learner turn still wait for "הבא" before the dialogue is done.
          for (let i = 0; i < 100 && !(await p.locator('[data-testid^="verdict-"]:visible').count()); i++) {
            const next = p.locator('[data-testid="dialogue-next"]:visible').first();
            if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
            await p.waitForTimeout(400);
          }
          await pause(2500); break;
        default: throw new Error('unhandled ' + ex.kind);
      }
      const v = await p.locator('[data-testid^="verdict-"]:visible').first().getAttribute('data-testid', { timeout: 5000 }).catch(() => 'no-verdict');
      await tapAll('[data-testid="feedback-audio"]');
      if (v !== 'verdict-correct') { await shot('fail'); console.log('VERDICT', tag, v); badVerdicts++; }
      await click('continue');
    } catch (e) { await shot('fail'); console.log('FAIL', tag, e.message.split('\n')[0]); await b.close(); server.close(); process.exit(1); }
  }
}
const t0 = Date.now();
// E2E_LESSONS=u09.l6,u10.l6 opens those lessons by URL right after onboarding (no linear path), for a quick look at one lesson.
const onlyLessons = (process.env.E2E_LESSONS || '').split(',').map((x) => x.trim()).filter(Boolean);
for (const id of onlyLessons) {
  const lesson = course.units.flatMap((u) => u.lessonsData).find((l) => l.id === id);
  if (!lesson) { console.log('E2E_LESSONS: unknown lesson ' + id); process.exit(2); }
  await gotoPage(base + 'lesson/' + id);
  await playLesson(lesson);
  await pause(1500); await shot('complete-' + id); stepNo++;
}
for (const unit of onlyLessons.length ? [] : pathUnits) {
  for (const lesson of unit.lessonsData) {
    if (byUrl) await gotoPage(base + 'lesson/' + lesson.id);
    else if (stepNo > 0) await openRow(lesson.id);
    stepNo++;
    await playLesson(lesson);
    await pause(1500); await shot('complete-' + lesson.id);
    await p.waitForTimeout(1200); await throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
  }
  if (unit.checkpoint) {
    if (byUrl) await gotoPage(base + 'checkpoint/' + unit.id);
    else await openRow('checkpoint-' + unit.id);
    await p.locator('[data-testid="checkpoint-start"]:visible').first().waitFor({ timeout: 8000 });
    await click('checkpoint-start'); await pause(500);
    await playLesson(checkpointLesson(unit));
    await p.locator('[data-testid="complete-checkpoint-title"]:visible').first().waitFor({ timeout: 8000 });
    await pause(1200); await shot('checkpoint-' + unit.id);
    await p.waitForTimeout(1200); await throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
  }
}
for (const lesson of onlyLessons.length ? [] : soundUnits.flatMap((u) => u.lessonsData)) {
  await gotoPage(base + 'lesson/' + lesson.id);
  stepNo++;
  await playLesson(lesson);
  await pause(1500); await shot('complete-' + lesson.id);
  await p.waitForTimeout(1200); await throughStories(); await click('complete-continue'); await pause(800);
}
await shot('learn-end');
// END_SHOTS=1: Today (with the review) and Words after the run, with the data it learned (UI review).
if (process.env.END_SHOTS) {
  await click('tab-learn'); await pause(1000); await shot('end-today');
  await click('tab-words'); await pause(1200); await shot('end-words');
  await click('words-selftest'); await pause(600); await shot('end-words-selftest');
  await click('words-direction'); await pause(600); await shot('end-words-arabic-first');
  await click('words-view-hard'); await pause(800); await shot('end-words-hard');
}
await harvest();
const { traced, problems: noClip, players } = audio;
await b.close(); server.close();
// Report every category before exiting, so one run shows all problems.
let failed = false;
// 200 audio requests for the whole course; fewer lessons (E2E_UNITS) trace proportionally fewer.
const minTraced = onlyLessons.length ? 1 : Math.min(200, 8 * stepNo);
if (traced < minTraced) { console.log(`only ${traced} audio requests traced (expected at least ${minTraced}): audio buttons are not exercised`); failed = true; }
if (players > 1) { console.log(`${players} audio players were created (must be exactly 1: a player per clip leaks native AudioTracks)`); failed = true; }
if (noClip.length) {
  const uniq = [...new Map(noClip.map((e) => [e.text, e])).values()];
  console.log(`${uniq.length} utterance(s) have no bundled audio clip (device voice / nothing):`);
  for (const e of uniq.slice(0, 40)) console.log('  ' + e.via + ': ' + e.text);
  failed = true;
}
if (badVerdicts) { console.log(`${badVerdicts} exercise(s) did not grade correct`); failed = true; }
// A lesson opened by URL (E2E_LESSONS, or E2E_UNITS that is not a prefix) starts without a tap on the page, so the browser refuses the first autoplay.
if (onlyLessons.length || byUrl) errs.splice(0, errs.length, ...errs.filter((e) => !/NotAllowedError: play\(\) failed/.test(e)));
if (errs.length) { console.log('console errors:', errs.slice(0, 8)); failed = true; }
if (failed) process.exit(1);
console.log(`Hints exercised (ADR 0020): listen_select text ${hintChecked ? 'yes' : 'no'}, production word ${itemHintChecked ? 'yes' : 'no'}`);
console.log(`Audio: ${traced} requests, all bundled clips`);
const secs = Math.round((Date.now() - t0) / 1000);
console.log(onlyLessons.length ? `Lessons ${onlyLessons.join(', ')} played (address ${G}): every exercise correct`
  : byUrl ? `Units ${units.map((u) => u.id).join(', ')} + checkpoints played by URL (address ${G}, ${secs}s): every exercise correct`
  : `All ${units.length} units + checkpoints played end to end (address ${G}, ${secs}s): every exercise correct`);
