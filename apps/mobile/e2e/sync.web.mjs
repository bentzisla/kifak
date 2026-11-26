// Two-device sync e2e against a LOCAL Worker (R-04, ADR 0007 §3): two browser contexts are two devices of one account.
//
//   pnpm --filter @app/mobile e2e:sync        (CHROMIUM_PATH for the browser, G=f for feminine address)
//
// One command, nothing committed is touched, nothing is left behind:
//  1. a web export with accounts switched on, built through app.config.js (E2E_GOOGLE_WEB_CLIENT_ID) into a temp dir, with a
//     PRIVATE Metro cache (TMPDIR=<temp> + --clear) so the shared /tmp cache never holds the test client id. app.json is not read-modified.
//     E2E_SYNC_WEB=<dir of an earlier export made by this script> skips the (slow) build while iterating on the script.
//  2. `wrangler dev` on a free port: local D1 (migrations applied) in a temp dir, the export assembled with the content packs
//     (backend/api/scripts/assemble-public.mjs) as its static assets, JWT_SECRET random, GOOGLE_CLIENT_IDS = the test client id.
//  3. No Google: backend/api/scripts/dev-seed-session.mjs seeds a user and one auth session per device in the local D1 and mints
//     the tokens the way src/auth/tokens.ts does; they are put in each browser's localStorage (`account.auth.tokens`, kv.web.ts).
//     Each device has its OWN session: devices sharing one refresh token would revoke the session on the first rotation.
//  4. The scenario (A and B = the same account):
//       A  onboards, plays u01.l1, syncs                  -> account screen: synced, nothing waiting
//       B  fresh device, opens the app, syncs             -> u01.l1 done, Continue = u01.l2, same XP / streak / lessons / words as A
//       B  plays u01.l2; A "Sync now"                     -> A shows l1 and l2 done, same numbers as B
//       A  offline plays u01.l3 (waiting for sync), B syncs meanwhile (no l3 yet), A back online and syncs -> B shows l3 done
//       A  (after its first sync) the anonymous usage log (ADR 0029) holds the lesson A played; made yesterday's, it is sent with no token on the
//          next start and stored by the Worker; the Settings switch turns it off and deletes the analytics id
// Exit 0 on success; on any failure a message, screenshots of both devices in e2e-shots/ (sync-FAIL-*.png) and exit 1.
import { chromium } from 'playwright';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectErrors, createHarness, loadCourse } from './lib/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const mobileDir = path.resolve(here, '..');
const apiDir = path.resolve(mobileDir, '../../backend/api');
const shotsDir = path.resolve(mobileDir, 'e2e-shots'); fs.mkdirSync(shotsDir, { recursive: true });
const course = loadCourse(here);
const G = process.env.G || 'm';
const CLIENT_ID = 'e2e-sync-test.apps.googleusercontent.com';
const JWT_SECRET = randomBytes(24).toString('hex');
const lessons = course.units.find((u) => u.id === 'u01').lessonsData; // u01.l1, l2, l3 are played (the course starts with u00 and the reading units)

const t0 = Date.now();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-sync-'));
const log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);

// ---- cleanup (always: success, failure, Ctrl-C) -------------------------------------------------------------------------
let browser; let worker; let workerLog = '';
let cleaned = false;
async function cleanup() {
  if (cleaned) return; cleaned = true;
  try { await browser?.close(); } catch { /* already gone */ }
  if (worker?.pid) {
    // A process group on POSIX; Windows has none, so its whole tree goes with taskkill.
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(worker.pid), '/T', '/F']);
    else { try { process.kill(-worker.pid, 'SIGKILL'); } catch { /* already gone */ } }
  }
  // Windows may still hold a file of the killed worker for a moment: retry, and never fail a passed run over a temp dir.
  try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (e) { console.log('could not remove ' + tmp + ': ' + e.code); }
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { void cleanup().then(() => process.exit(130)); });

class Check extends Error {}
const check = (cond, msg) => { if (!cond) throw new Check(msg); };

// ---- helpers: processes -------------------------------------------------------------------------------------------------
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  s.on('error', reject);
});
function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status})\n${(r.stdout || '') + (r.stderr || '')}`.slice(-3000));
  return r.stdout;
}
// wrangler's own JS entry through node: `node_modules/.bin/wrangler` is a shell shim that Windows cannot spawn (ENOENT).
const wranglerJs = path.join(apiDir, 'node_modules/wrangler/bin/wrangler.js');
const wranglerEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1', WRANGLER_LOG_PATH: path.join(tmp, 'wrangler-logs'), WRANGLER_REGISTRY_PATH: path.join(tmp, 'wrangler-registry'), NO_COLOR: '1' };

// ---- the scenario -------------------------------------------------------------------------------------------------------
async function main() {
  // 1. the web export
  let webDir = process.env.E2E_SYNC_WEB;
  if (webDir) { webDir = path.resolve(webDir); log('reusing the web export', webDir); }
  else {
    webDir = path.join(tmp, 'web'); const metroTmp = path.join(tmp, 'metro-tmp'); fs.mkdirSync(metroTmp);
    log('exporting the web app with accounts on (private Metro cache; about 2 minutes)');
    run('npx', ['expo', 'export', '--clear', '--platform', 'web', '--output-dir', webDir],
      { cwd: mobileDir, env: { ...process.env, TMPDIR: metroTmp, E2E_GOOGLE_WEB_CLIENT_ID: CLIENT_ID, EXPO_OFFLINE: '1', CI: '1' } });
    check(fs.readdirSync(webDir).includes('index.html'), 'the web export has no index.html');
  }

  // 2. the Worker
  const pub = path.join(tmp, 'public'); const state = path.join(tmp, 'd1');
  run('node', ['scripts/assemble-public.mjs', '--out', pub, '--web', webDir], { cwd: apiDir });
  log('applying the D1 migrations (local)');
  run(process.execPath, [wranglerJs, 'd1', 'migrations', 'apply', 'arabic', '--local', '--persist-to', state], { cwd: apiDir, env: wranglerEnv });

  // 3. the account: one user, one auth session per device
  const seedSql = path.join(tmp, 'seed.sql');
  const seeded = JSON.parse(run('node', ['scripts/dev-seed-session.mjs', '--secret', JWT_SECRET, '--sql-out', seedSql, '--sessions', '2', '--name', 'Sync Test'], { cwd: apiDir }));
  run(process.execPath, [wranglerJs, 'd1', 'execute', 'arabic', '--local', '--persist-to', state, '--file', seedSql], { cwd: apiDir, env: wranglerEnv });

  const port = await freePort(); const inspector = await freePort();
  const base = `http://127.0.0.1:${port}/`;
  worker = spawn(process.execPath, [wranglerJs, 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', String(inspector), '--persist-to', state, '--assets', pub,
    '--var', `JWT_SECRET:${JWT_SECRET}`, '--var', `GOOGLE_CLIENT_IDS:${CLIENT_ID}`, '--var', `APP_ORIGIN:${base.slice(0, -1)}`],
    { cwd: apiDir, env: wranglerEnv, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  worker.stdout.on('data', (d) => { workerLog = (workerLog + d).slice(-4000); });
  worker.stderr.on('data', (d) => { workerLog = (workerLog + d).slice(-4000); });
  let workerExit; worker.on('exit', (c) => { workerExit = c; });
  for (let i = 0; i < 120; i++) {
    if (workerExit !== undefined) throw new Error(`wrangler dev exited (${workerExit})\n${workerLog}`);
    try { const r = await fetch(base + 'v1/health'); if (r.ok) break; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
    if (i === 119) throw new Error('wrangler dev did not come up\n' + workerLog);
  }
  log('Worker up on', base);
  const me = await fetch(base + 'v1/me', { headers: { authorization: `Bearer ${seeded.sessions[0].accessToken}` } });
  check(me.ok, `the seeded access token is refused by the Worker: GET /v1/me -> ${me.status}`);

  // 4. two devices
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const devices = {};
  for (const [name, i] of [['A', 0], ['B', 1]]) {
    const context = await browser.newContext({ viewport: { width: 400, height: 860 } });
    // Only when the device has no tokens yet: a reload must not put an older refresh token back.
    await context.addInitScript(([key, value]) => { try { if (!localStorage.getItem(key)) localStorage.setItem(key, value); } catch { /* blocked */ } },
      ['account.auth.tokens', JSON.stringify(seeded.sessions[i])]);
    const page = await context.newPage();
    const pageErrors = []; page.on('pageerror', (e) => { if (!/AbortError: The play\(\) request was interrupted/.test(String(e))) pageErrors.push(String(e)); });
    collectErrors(page); // keeps the console error filter of the other scripts alive for the harness
    const h = createHarness({ page, course, G, shotsDir, shotPrefix: 'sync-' + name, die: async (code) => { await cleanup(); process.exit(code); } });
    devices[name] = { name, context, page, h, pageErrors };
  }
  const A = devices.A; const B = devices.B;
  // B's warm-up answers come from the exercises it has not played itself: it knows what A played.
  const played = (dev, lesson) => { dev.h.state.playedExercises.push(...lesson.exercises); };

  // ---- UI readers --------------------------------------------------------------------------------------------------------
  const { sel } = A.h;
  const closeWhatsNew = async (d) => { const c = d.page.locator(sel('whats-new-close')).first(); if (await c.count()) await c.click({ timeout: 2000 }).catch(() => {}); };
  // The path rows (rowText, openRow) are on the path tab since the 2026-11 redesign.
  const toLearn = async (d) => { await toTabs(d); await d.h.click('tab-learn'); await d.h.pause(600); await closeWhatsNew(d); await d.h.click('tab-path'); await d.h.pause(600); };
  // From a sub-screen (Settings, the account) the tabs are not on screen: the root route brings them back.
  const toTabs = async (d) => { if (!(await d.h.visible('tab-profile'))) { await d.page.goto(base); await d.h.pause(2500); } await closeWhatsNew(d); };
  const toProfile = async (d) => { await toTabs(d); await d.h.click('tab-profile'); await d.h.pause(800); };
  async function toAccount(d) {
    if (await d.h.visible('account-sync')) return;
    // The account sits at the top of the settings since the 2026-11 redesign.
    await toProfile(d);
    await d.h.click('profile-settings'); await d.h.pause(800);
    await d.h.click('settings-account');
    await d.page.locator(sel('account-sync')).first().waitFor({ timeout: 15000 });
  }
  const leaveAccount = async (d) => { if (await d.h.visible('account-back')) await d.h.click('account-back'); };
  /** "Sync now" on the Account screen, then waits for "סונכרן ..." with nothing waiting. Returns the screen's sync line. */
  async function syncNow(d) {
    await toAccount(d);
    await d.h.click('account-sync-now'); await d.h.pause(900);
    for (let i = 0; i < 60; i++) {
      const status = await d.page.locator(sel('account-sync-status')).first().innerText();
      if (/^סונכרן/.test(status) && !(await d.h.visible('account-sync-pending'))) return status;
      await d.page.waitForTimeout(500);
    }
    throw new Check(`device ${d.name}: the sync never settled (last line: ${await d.page.locator(sel('account-sync-status')).first().innerText()})`);
  }
  // The Me tab's three numbers (words learned, lessons played, days in a row) since the 2026-11 redesign; XP is not shown there any more.
  async function stats(d) {
    await leaveAccount(d); await toProfile(d);
    await d.page.locator('[aria-label^="מילים: "]:visible').first().waitFor({ timeout: 10000 });
    const read = await d.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[aria-label]')]
      .filter((el) => el.offsetParent !== null).map((el) => /^(מילים|מילה|שיעורים|שיעור|ימים ברצף|יום ברצף): (\d+)$/.exec(el.getAttribute('aria-label')))
      .filter(Boolean).map((m) => [m[1].startsWith('מיל') ? 'words' : m[1].startsWith('שיעור') ? 'lessons' : 'streak', Number(m[2])])));
    return { streak: read.streak, lessons: read.lessons, words: read.words };
  }
  const rowText = async (d, id) => {
    if (!(await d.h.visible('lesson-row-' + id)) && (await d.h.visible('tab-path'))) await d.h.click('tab-path');
    const row = d.page.locator(`[data-testid="lesson-row-${id}"]:visible`).first(); return (await row.count()) ? (await row.innerText()).replace(/\s+/g, ' ') : '(no row)'; };
  // Since the 2026-11 redesign a finished lesson's row ends with its best accuracy (labelled "הושלם, דיוק N%") and the next
  // lesson's row carries the minutes chip ("5 דק׳").
  const isDone = async (d, id) => { await rowText(d, id); return (await d.page.locator(`[data-testid="lesson-row-${id}"]:visible [aria-label^="הושלם"]`).count()) > 0; };
  const isNext = async (d, id) => /דק׳/.test(await rowText(d, id));
  /** Re-syncs (Sync now) up to `tries` times until `pred()` holds: a 429 pacing or a race with the other device is not a failure. */
  async function eventually(d, what, pred, tries = 6) {
    for (let i = 0; i < tries; i++) {
      await syncNow(d); await leaveAccount(d); await toLearn(d);
      if (await pred()) return;
      log(`device ${d.name}: ${what} not there yet (try ${i + 1}/${tries})`); await d.page.waitForTimeout(2500);
    }
    throw new Check(`device ${d.name}: ${what}`);
  }
  async function play(d, lesson, { first = false } = {}) {
    if (!first) { await toLearn(d); await d.h.openRow(lesson.id); }
    await d.h.playLesson(lesson); await d.h.readComplete(lesson.id); played(d, lesson);
    await d.h.pause(1000);
  }

  // ---- A: onboarding, u01.l1, sync ----------------------------------------------------------------------------------------
  log('device A: onboarding and u01.l1');
  await A.page.goto(base); await A.h.pause(2500);
  await A.h.onboard();
  await play(A, lessons[0], { first: true });
  const lineA = await syncNow(A);
  log('device A synced:', lineA);
  await leaveAccount(A);
  const statsA1 = await stats(A);
  log('device A stats', JSON.stringify(statsA1));
  check(statsA1.lessons === 1 && statsA1.words > 0, `device A after u01.l1 has odd stats ${JSON.stringify(statsA1)}`);

  // ---- anonymous usage data (ADR 0029 §2-§4): noted on the device, sent once the day is over, off with the switch ------------
  // The store's key/value rows live in IndexedDB (`kifak` / `kv`, key `arabic.kv.<key>`, JSON text).
  const kvOf = (d, key) => d.page.evaluate((full) => new Promise((resolve) => {
    const open = indexedDB.open('kifak', 1);
    open.onerror = () => resolve(null);
    open.onsuccess = () => {
      const get = open.result.transaction('kv', 'readonly').objectStore('kv').get(full);
      get.onerror = () => resolve(null);
      get.onsuccess = () => { let v = get.result ?? null; try { while (typeof v === 'string') v = JSON.parse(v); } catch { /* a plain string */ } resolve(v); };
    };
  }), 'arabic.kv.' + key);
  log('device A: the usage log');
  const usageLog = await kvOf(A, 'usage_log');
  const usageDays = Object.keys(usageLog ?? {});
  check(usageDays.length === 1, `device A should have noted one day of usage, has ${JSON.stringify(usageDays)}`);
  const todayLog = usageLog[usageDays[0]];
  check(todayLog.lessonsDone === 1 && todayLog.lessons.map((l) => l.lessonId).join() === lessons[0].id && todayLog.lessons.every((l) => l.completed && l.activeSeconds >= 0 && l.firstTryShare >= 0),
    `device A's usage log should hold u01.l1, played to the end: ${JSON.stringify(todayLog.lessons)}`);
  check(Object.keys(todayLog.kinds).length > 0, 'device A noted no answer times per exercise kind');
  check(!JSON.stringify(usageLog).includes('Sync Test') && !/[֐-ۿ]/.test(JSON.stringify(usageLog)), 'the usage log holds a name or Hebrew/Arabic text');
  const usageRows = () => JSON.parse(run(process.execPath, [wranglerJs, 'd1', 'execute', 'arabic', '--local', '--persist-to', state, '--json', '--command', 'SELECT analytics_id, day, platform, lessons_done, lessons FROM usage_days'], { cwd: apiDir, env: wranglerEnv }))[0].results;
  check(usageRows().length === 0, 'a usage day reached the Worker before the day was over');
  // The day is over: the same log under yesterday's date. The next start of the app sends it, with no token.
  const yesterday = new Date(new Date(usageDays[0] + 'T12:00:00Z').getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await A.page.evaluate(([full, value]) => new Promise((resolve, reject) => {
    const open = indexedDB.open('kifak', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => { const tx = open.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(value, full); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); };
  }), ['arabic.kv.usage_log', JSON.stringify(JSON.stringify({ [yesterday]: todayLog }))]);
  const usageRequest = A.page.waitForRequest((r) => r.url().endsWith('/v1/usage') && r.method() === 'POST', { timeout: 30000 });
  const usageResponse = A.page.waitForResponse((r) => r.url().endsWith('/v1/usage'), { timeout: 30000 });
  await A.page.goto(base);
  const sentUsage = await usageRequest;
  check((await usageResponse).status() === 204, `POST /v1/usage answered ${(await usageResponse).status()}`);
  check(!('authorization' in sentUsage.headers()) && !('cookie' in sentUsage.headers()), 'the usage batch carried a token or a cookie');
  const batch = sentUsage.postDataJSON();
  check(/^[0-9a-f]{32}$/.test(batch.analyticsId) && batch.platform === 'web' && batch.days.length === 1 && batch.days[0].day === yesterday, `odd usage batch: ${JSON.stringify(batch).slice(0, 400)}`);
  check(!JSON.stringify(batch).includes(seeded.userId) && !JSON.stringify(batch).includes('Sync Test'), 'the usage batch names the account');
  await A.h.pause(1500);
  const stored = usageRows();
  check(stored.length === 1 && stored[0].analytics_id === batch.analyticsId && stored[0].day === yesterday && stored[0].platform === 'web' && stored[0].lessons_done === 1,
    `the Worker should hold exactly that usage day: ${JSON.stringify(stored).slice(0, 400)}`);
  check(Object.keys((await kvOf(A, 'usage_log')) ?? {}).length === 0, 'the delivered day is still in the device log');
  // The switch (Settings > עוד): off deletes the analytics id at once.
  check((await kvOf(A, 'analytics_id')) === batch.analyticsId, 'the device does not hold the analytics id it sent');
  await toProfile(A); await A.h.click('profile-settings'); await A.h.pause(800);
  await A.page.locator(sel('settings-usage')).first().scrollIntoViewIfNeeded();
  await A.page.screenshot({ path: `${shotsDir}/sync-A-usage-switch.png` });
  await A.h.click('settings-usage'); await A.h.pause(1200);
  check((await kvOf(A, 'usage_consent')) === 0 || (await kvOf(A, 'usage_consent')) === '0', `the switch did not save "off": ${JSON.stringify(await kvOf(A, 'usage_consent'))}`);
  check(!(await kvOf(A, 'analytics_id')), 'turning the switch off left the analytics id on the device');
  // Back on: the rest of the scenario plays with the default.
  await A.h.click('settings-usage'); await A.h.pause(800);
  log('usage: noted, sent once the day was over, stored by the Worker, and off with the switch');

  // ---- B: a fresh device of the same account -----------------------------------------------------------------------------
  log('device B: fresh start');
  await B.page.goto(base); await B.h.pause(3000);
  // A fresh device that is already signed in boots on the onboarding screen (nothing local yet). Its first sync pulls A's
  // events and marks it onboarded in the store, but the onboarding screen does not leave by itself (it is only reachable
  // like this through injected tokens: the real app signs in after onboarding), so the script waits for that sync and
  // reloads, which is what a learner would do too.
  if (await B.h.visible('name-input')) {
    log('device B opened on the onboarding screen; waiting for its first sync, then reloading');
    await B.page.waitForTimeout(6000);
    await B.page.goto(base); await B.h.pause(3000); // the root route redirects by the saved prefs (a reload would stay on /onboarding)
  }
  for (let i = 0; i < 30 && !(await B.h.visible('tab-learn')); i++) await B.page.waitForTimeout(500);
  if (!(await B.h.visible('tab-learn'))) {
    await B.page.screenshot({ path: `${shotsDir}/sync-B-not-onboarded.png` });
    throw new Check('device B did not reach Learn after its first sync and a reload although the account has history (see e2e-shots/sync-B-not-onboarded.png)');
  }
  await eventually(B, 'u01.l1 is not shown as done after the first sync', () => isDone(B, lessons[0].id));
  check(await isNext(B, lessons[1].id), `device B: u01.l2 should be the next lesson; its row says: ${await rowText(B, lessons[1].id)}`);
  await B.h.click('tab-learn'); await B.h.pause(600); // Continue is on Today
  await B.h.click('continue-path'); await B.h.pause(1500);
  check(B.page.url().includes(lessons[1].id), `device B: Continue should open ${lessons[1].id}, but the page is ${B.page.url()}`);
  await B.page.goBack(); await B.h.pause(1000);
  await B.page.screenshot({ path: `${shotsDir}/sync-B-after-first-sync.png` });
  const statsB1 = await stats(B);
  log('device B stats', JSON.stringify(statsB1));
  check(JSON.stringify(statsB1) === JSON.stringify(statsA1), `device B's numbers differ from A's after the first sync: B ${JSON.stringify(statsB1)} vs A ${JSON.stringify(statsA1)}`);

  // ---- B plays u01.l2, A syncs ---------------------------------------------------------------------------------------------
  played(B, lessons[0]);
  log('device B: u01.l2');
  await play(B, lessons[1]);
  await syncNow(B);
  await leaveAccount(A);
  await eventually(A, 'u01.l1 and u01.l2 should both be done after "Sync now"', async () => (await isDone(A, lessons[0].id)) && (await isDone(A, lessons[1].id)));
  check(await isNext(A, lessons[2].id), `device A: u01.l3 should be the next lesson; its row says: ${await rowText(A, lessons[2].id)}`);
  const statsA2 = await stats(A); const statsB2 = await stats(B);
  log('after l2: A', JSON.stringify(statsA2), 'B', JSON.stringify(statsB2));
  check(statsA2.lessons === 2 && statsB2.lessons === 2, `both devices should have 2 lessons: A ${JSON.stringify(statsA2)} B ${JSON.stringify(statsB2)}`);
  check(JSON.stringify(statsA2) === JSON.stringify(statsB2), `numbers differ after l2: A ${JSON.stringify(statsA2)} vs B ${JSON.stringify(statsB2)}`);
  check(statsA2.words > statsA1.words, `l2 did not add words on A: ${JSON.stringify(statsA1)} -> ${JSON.stringify(statsA2)}`);

  // ---- offline: A plays u01.l3 without a connection ---------------------------------------------------------------------
  log('device A: offline, u01.l3');
  await toLearn(A);
  await A.context.setOffline(true); await A.h.pause(800);
  await play(A, lessons[2]);
  await toAccount(A);
  await A.h.pause(3500); // the debounced sync after the session fails on its own
  const offlineLine = await A.page.locator(sel('account-sync-status')).first().innerText();
  check(await A.h.visible('account-sync-pending'), `device A offline: u01.l3 should be waiting for sync (line: "${offlineLine}")`);
  log('device A offline line:', offlineLine);
  await syncNow(B); await leaveAccount(B); await toLearn(B);
  check(!(await isDone(B, lessons[2].id)), 'device B shows u01.l3 done although A has not been online since playing it');
  await A.context.setOffline(false); await A.h.pause(1500);
  await syncNow(A);
  await leaveAccount(B);
  await eventually(B, 'u01.l3 should be done after A came back online', () => isDone(B, lessons[2].id));
  await leaveAccount(A);
  const statsA3 = await stats(A); const statsB3 = await stats(B);
  log('after l3: A', JSON.stringify(statsA3), 'B', JSON.stringify(statsB3));
  check(statsA3.lessons === 3 && JSON.stringify(statsA3) === JSON.stringify(statsB3), `numbers differ after l3: A ${JSON.stringify(statsA3)} vs B ${JSON.stringify(statsB3)}`);
  check(statsA3.words >= statsA2.words, `l3 lost words: ${statsA2.words} -> ${statsA3.words}`);

  for (const d of [A, B]) check(d.pageErrors.length === 0, `device ${d.name} had page errors: ${JSON.stringify(d.pageErrors.slice(0, 4))}`);
  for (const d of [A, B]) if (d.h.problems.length) throw new Check(`device ${d.name}: ${d.h.problems.length} lesson problem(s): ${d.h.problems.slice(0, 3).join(' | ')}`);
  return { statsA3 };

}

try {
  const { statsA3 } = await main();
  console.log(`Two-device sync played end to end (u01.l1-l3, address ${G}, ${Math.round((Date.now() - t0) / 1000)}s; final ${JSON.stringify(statsA3)})`);
  await cleanup();
  process.exit(0);
} catch (e) {
  console.log('FAIL', e instanceof Check ? e.message : e?.stack || e);
  if (workerLog && (!(e instanceof Check) || process.env.E2E_SYNC_VERBOSE)) console.log('--- worker log tail ---\n' + workerLog.slice(-1500));
  try {
    for (const ctx of browser?.contexts() ?? []) for (const [i, pg] of ctx.pages().entries()) await pg.screenshot({ path: `${shotsDir}/sync-FAIL-${browser.contexts().indexOf(ctx) === 0 ? 'A' : 'B'}${i || ''}.png` }).catch(() => {});
    console.log(`screenshots: ${shotsDir}/sync-FAIL-*.png`);
  } catch { /* best effort */ }
  await cleanup();
  process.exit(1);
}
