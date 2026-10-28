// Web storage (audit #30): progress lives in IndexedDB and survives a reload; an older build's localStorage data moves
// into IndexedDB on the first start. Usage: pnpm --filter @app/mobile e2e:storage (after export:web).
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectErrors, createHarness, loadCourse, serveDist } from './lib/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const course = loadCourse(here);
const { server, base } = serveDist(here);
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const problems = [];
const die = (msg) => { problems.push(msg); };

/** The page's IndexedDB keys of the progress store, and its `arabic.*` localStorage keys. */
const stored = (p) => p.evaluate(async () => {
  const db = await new Promise((res, rej) => { const r = indexedDB.open('kifak', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const keys = await new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').getAllKeys(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  db.close();
  return { idb: keys.map(String).sort(), ls: Object.keys(localStorage).filter((k) => k.startsWith('arabic.')).sort() };
});
const onLearn = async (p) => (await p.locator('[data-testid="continue-path"]:visible').count()) > 0;

// 1. A new learner: onboarding is written to IndexedDB, and a reload opens Learn.
{
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => { window.__E2E_PLAIN__ = true; });
  const errs = collectErrors(p);
  const h = createHarness({ page: p, course, G: 'm', shotsDir: path.resolve(here, '../e2e-shots'), shotPrefix: 'storage', die });
  await p.goto(base); await p.waitForTimeout(2500);
  await h.onboard();
  await p.waitForTimeout(1000);
  const s = await stored(p);
  if (!s.idb.includes('arabic.prefs')) die('prefs not in IndexedDB: ' + JSON.stringify(s));
  if (s.ls.includes('arabic.prefs')) die('prefs also in localStorage: ' + JSON.stringify(s));
  // Onboarding opens the first lesson; a fresh load of the app's root must find the learner and open Learn.
  await p.goto(base); await p.waitForTimeout(3000);
  if (!(await onLearn(p))) { await p.screenshot({ path: path.resolve(here, '../e2e-shots/storage-reload.png') }); die('after a reload the app did not open Learn (progress lost?) at ' + p.url() + ', onboarding shown: ' + (await p.locator('[data-testid="name-input"]').count())); }
  if (errs.length) die('console errors: ' + errs.slice(0, 3).join(' | '));
  await ctx.close();
}

// 2. An older build's data in localStorage: the app opens with it, and it moves to IndexedDB.
{
  const ctx = await b.newContext({ viewport: { width: 400, height: 860 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__E2E_PLAIN__ = true;
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('arabic.prefs', JSON.stringify({ name: 'דנה', addressGender: 'f', onboarded: true }));
    }
  });
  await p.goto(base); await p.waitForTimeout(3000);
  if (!(await onLearn(p))) die('the localStorage learner was sent to onboarding');
  await p.waitForTimeout(500);
  const s = await stored(p);
  if (!s.idb.includes('arabic.prefs') || s.ls.includes('arabic.prefs')) die('localStorage data did not move to IndexedDB: ' + JSON.stringify(s));
  await p.reload(); await p.waitForTimeout(3000);
  if (!(await onLearn(p))) die('after the move a reload lost the learner');
  await ctx.close();
}

console.log(problems.length ? 'FAIL\n' + problems.join('\n') : 'OK: progress in IndexedDB survives a reload, and localStorage data moves there');
await b.close(); server.close();
process.exit(problems.length ? 1 : 0);
