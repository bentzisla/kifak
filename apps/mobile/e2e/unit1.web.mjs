// Web smoke test: onboarding, then plays every lesson of Unit 1 with the authored answers and expects
// every exercise to grade correct. Usage: pnpm --filter @app/mobile e2e:web  (G=f for feminine address).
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
const G = process.env.G || 'm';
const lessons = course.units[0].lessonsData;
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 400, height: 860 } });
const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
let badVerdicts = 0;
const pause = (ms = 350) => p.waitForTimeout(ms);
const click = async (id) => { await p.locator(`[data-testid="${id}"]:visible`).first().click({ timeout: 8000 }); await pause(); };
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
await click('start-letters'); await click('onb-next');
await click('goal-10'); await click('onb-next'); await pause(1500);
for (const [li, lesson] of lessons.entries()) {
  if (li > 0) { await click('continue-path'); await pause(1000); }
  for (const [ei, ex] of lesson.exercises.entries()) {
    const tag = `${lesson.id}#${ei} ${ex.kind}`;
    try {
      switch (ex.kind) {
        case 'intro_card': case 'grammar_tip': await click('continue'); continue;
        case 'listen_select': case 'read_select': case 'translate_select': case 'what_would_you_say': case 'fill_gap':
          await click('option-' + ex.answer); await click('check'); break;
        case 'tile_build': await tiles(rg(ex.answer).ar); await click('check'); break;
        case 'tile_build_he': await tiles(ex.answerHe); await click('check'); break;
        case 'type_translit': await p.getByTestId('typing-input').fill(ex.answers[0]); await pause(); await click('check'); break;
        case 'match_pairs': for (let i = 0; i < ex.pairs.length; i++) { await click('pair-ar-' + i); await click('pair-he-' + i); } break;
        case 'speak': case 'speak_respond': await click('self-ok'); break;
        case 'dialogue':
          for (const line of ex.lines) {
            if (!line.userTask) continue;
            await pause(1500);
            if (line.userTask === 'speak') await click('self-ok');
            else if (line.userTask === 'select') await click('option-' + line.answer);
            else { await tiles(rg(line.text).ar); await click('line-check'); }
          }
          await pause(2500); break;
        default: throw new Error('unhandled ' + ex.kind);
      }
      const v = await p.locator('[data-testid^="verdict-"]:visible').first().getAttribute('data-testid', { timeout: 5000 }).catch(() => 'no-verdict');
      if (v !== 'verdict-correct') { await shot('fail'); console.log('VERDICT', tag, v); badVerdicts++; }
      await click('continue');
    } catch (e) { await shot('fail'); console.log('FAIL', tag, e.message.split('\n')[0]); await b.close(); server.close(); process.exit(1); }
  }
  await pause(1500); await shot('complete-' + li);
  await click('complete-continue'); await pause(800);
}
await shot('learn-end');
await b.close(); server.close();
if (badVerdicts) { console.log(`${badVerdicts} exercise(s) did not grade correct`); process.exit(1); }
if (errs.length) { console.log('console errors:', errs.slice(0, 8)); process.exit(1); }
console.log(`Unit 1 played end to end (address ${G}): every exercise correct`);
