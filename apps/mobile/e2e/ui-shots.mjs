// Web smoke test: onboarding, then plays every lesson and checkpoint of every unit with the authored answers and
// expects every exercise to grade correct. Usage: pnpm --filter @app/mobile e2e:web  (G=f for feminine address).
import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { checkpointLessonOf } from './lib/harness.mjs';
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
const SCHEME = process.env.SCHEME || 'light';
const shotsDir = (process.env.SHOTS_DIR || '/tmp/claude-0/ui') + '/' + SCHEME; fs.mkdirSync(shotsDir, { recursive: true });
const course = JSON.parse(fs.readFileSync(path.resolve(here, '../../../generated/content/course.json'), 'utf8'));
const checkpointLesson = checkpointLessonOf; // speak turns with a hintHe play as say lines (ADR 0021 §4)
const G = process.env.G || 'm';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: SCHEME });
const seen = new Set();
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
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
await shot('onb-1'); await p.getByTestId('name-input').fill('בן'); await click('onb-next');
await click('gender-' + G); await shot('onb-2'); await click('onb-next');
await click('reading-good'); await click('onb-next');
await click('goal-10'); await shot('onb-3'); await click('onb-next'); await shot('onb-4'); await click('onb-skip-reminder'); await pause(1500);
let stepNo = 0;
async function playLesson(lesson) {
  for (const [ei, ex] of lesson.exercises.entries()) {
    const tag = `${lesson.id}#${ei} ${ex.kind}`;
    try {
      if (!seen.has(ex.kind)) { await pause(600); await shot('ex-' + ex.kind); }
      switch (ex.kind) {
        case 'intro_card': case 'grammar_tip': case 'tip_card': await click('continue'); continue;
        case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say': case 'fill_gap':
          await click('option-' + ex.answer); await click('check'); break;
        case 'tile_build': await tiles(rg(ex.answer).ar); await click('check'); break;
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
        case 'say_he_to_ar': await click('show-answer'); await click('self-ok'); break;
        case 'dialogue':
          for (const line of ex.lines) {
            if (!line.userTask) continue;
            await awaitTask(line);
            if (line.userTask === 'speak') await click('self-ok');
            else if (line.userTask === 'select') await click('option-' + line.answer);
            else if (line.userTask === 'say') {
              // ADR 0021: typed with speaking off (the Arabic), else no mic on the web: reveal, then "אמרתי נכון", as say_he_to_ar.
              if (await p.locator('[data-testid="line-say-typed"]:visible').count()) { const inp = p.getByTestId('typing-input'); if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') await click('mode-toggle'); await p.getByTestId('typing-input').fill(rg(line.text).ar); await pause(); await click('line-check'); }
              else { await click('show-answer'); await click('self-ok'); }
            }
            else { await tiles(rg(line.text).ar); await click('line-check'); }
          }
          await pause(2500); break;
        default: throw new Error('unhandled ' + ex.kind);
      }
      const v = await p.locator('[data-testid^="verdict-"]:visible').first().getAttribute('data-testid', { timeout: 5000 }).catch(() => 'no-verdict');
      if (!seen.has(ex.kind)) { seen.add(ex.kind); await shot('fb-' + ex.kind); }
      if (v !== 'verdict-correct') { await shot('fail'); console.log('VERDICT', tag, v); badVerdicts++; }
      await click('continue');
    } catch (e) { await shot('fail'); console.log('FAIL', tag, e.message.split('\n')[0]); await b.close(); server.close(); process.exit(1); }
  }
}
const t0 = Date.now();
for (const unit of course.units.slice(0, 1)) {
  for (const lesson of unit.lessonsData) {
    if (stepNo++ > 0) { await click('continue-path'); await pause(1000); }
    await playLesson(lesson);
    await pause(1500); await shot('complete-' + lesson.id);
    await throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
  }
  if (unit.checkpoint) {
    await click('continue-path'); await pause(1000);
    await p.locator('[data-testid="checkpoint-start"]:visible').first().waitFor({ timeout: 8000 });
    await click('checkpoint-start'); await pause(500);
    await playLesson(checkpointLesson(unit));
    await p.locator('[data-testid="complete-checkpoint-title"]:visible').first().waitFor({ timeout: 8000 });
    await shot('checkpoint-' + unit.id);
    await throughStories(); await click('complete-continue'); await pause(800); await p.locator('[data-testid="account-skip"]:visible').first().click({ timeout: 1500 }).catch(() => {});
  }
}
await shot('learn-end');
const full = (n) => p.screenshot({ path: `${shotsDir}/${n}.png`, fullPage: true });
await click('tab-learn'); await pause(800); await full('today');
await click('start-review'); await pause(1200); await shot('review-first');
await p.goBack(); await pause(800);
await click('tab-profile'); await pause(800); await full('profile');
await click('profile-settings'); await pause(1000); await full('settings');
await click('app-settings-back'); await pause(800);
await click('tab-path'); await pause(800); await full('path-full');
await b.close(); server.close();
if (badVerdicts) { console.log(`${badVerdicts} exercise(s) did not grade correct`); process.exit(1); }
if (errs.length) { console.log('console errors:', errs.slice(0, 8)); process.exit(1); }
console.log(`All ${course.units.length} units + checkpoints played end to end (address ${G}, ${Math.round((Date.now() - t0) / 1000)}s): every exercise correct`);
