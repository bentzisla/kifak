// UX audit screenshots: onboarding, then the lessons of the units named, through the e2e harness (every exercise answered
// right), with a screenshot of every new screen state (one each 0.9 s, duplicates dropped), then every tab and screen.
// Look at the pictures, at phone and small-phone sizes, in light and dark (UX audit, 2026-11-21).
//   E2E_NO_ACCOUNTS=1 pnpm --filter @app/mobile export:web
//   OUT=/tmp/ux SCHEME=dark W=360 H=640 G=f UNITS=u01 LESSONS=3 node apps/mobile/e2e/ux-audit.mjs
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHarness, loadCourse, serveDist } from './lib/harness.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const { server, base } = serveDist(here);
const SCHEME = process.env.SCHEME || 'light';
const W = +(process.env.W || 393), H = +(process.env.H || 852);
const out = (process.env.OUT || '/tmp/audit') + '/' + (process.env.TAG || `${SCHEME}-${W}`); fs.mkdirSync(out, { recursive: true });
const course = loadCourse(here);
const G = process.env.G || 'm';
const UNITS = (process.env.UNITS || 'u01').split(',');
const LESSONS = +(process.env.LESSONS || 99);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: SCHEME });
const errs = []; p.on('pageerror', e => errs.push(String(e)));
const die = async (c) => { console.log('die', c); await screens(); await b.close(); server.close(); process.exit(c); };
const h = createHarness({ page: p, course, G, shotsDir: out, shotPrefix: 'h', die });
let n = 0; const seen = new Set(); let tag = 'x';
async function snap(name = tag, fullPage = false) {
  try { const buf = await p.screenshot({ fullPage }); const k = crypto.createHash('md5').update(buf).digest('hex'); if (seen.has(k)) return; seen.add(k);
    fs.writeFileSync(`${out}/${String(++n).padStart(3, '0')}-${name}.png`, buf); } catch {}
}
let ticking = false; const ticker = setInterval(async () => { if (ticking) return; ticking = true; await snap(); ticking = false; }, 900);
async function screens() {
  clearInterval(ticker);
  const tryClick = async (id) => { const l = p.locator(`[data-testid="${id}"]:visible`).first(); if (await l.count()) { await l.click().catch(() => {}); await p.waitForTimeout(1200); return true; } return false; };
  for (const tab of ['learn', 'path', 'words', 'friends', 'profile']) { if (await tryClick('tab-' + tab)) { await snap('tab-' + tab); await snap('tab-' + tab + '-full', true); } }
  if (await tryClick('tab-words')) { if (await tryClick('words-tab-letters')) await snap('words-letters'); await tryClick('words-tab-words'); if (await tryClick('words-selftest')) await snap('words-selftest'); if (await tryClick('words-review')) await snap('words-review'); }
  for (const r of ['learn', 'level', 'week', 'account', 'settings', 'settings/storage', 'settings/challenge', 'voice', 'add', 'nope-404']) {
    await p.goto(base + r).catch(() => {}); await p.waitForTimeout(2500); await snap('route-' + r.replace('/', '_')); await snap('route-full-' + r.replace('/', '_'), true);
  }
  await p.goto(base + 'learn'); await p.waitForTimeout(2000);
  if (await tryClick('continue-path')) { await snap('lesson-open'); if (await tryClick('close')) await snap('exit-dialog'); }
}
try {
  await p.goto(base); await p.waitForTimeout(2500); tag = 'onb';
  await h.onboard();
  let k = 0;
  for (const uid of UNITS) {
    const unit = course.units.find(u => u.id === uid);
    for (const lesson of unit.lessonsData.slice(0, LESSONS)) {
      tag = lesson.id;
      if (k++ > 0) await h.openRow(lesson.id);
      await h.playLesson(lesson);
      tag = 'complete-' + lesson.id;
      await h.readComplete(lesson.id);
    }
  }
} catch (e) { console.log('ERR', e.message.split('\n')[0]); }
tag = 'screens'; await screens();
console.log('errors:', [...new Set(errs)].slice(0, 15), 'problems:', h.problems.slice(0, 10));
await b.close(); server.close();
