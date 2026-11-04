// Learn, Profile and Settings screenshots in light and dark after onboarding (UI review of the restyle packages).
// Usage: node e2e/learn-shots.mjs  (SHOTS_DIR to choose the folder; CHROMIUM_PATH to use an installed browser).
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
const out = process.env.SHOTS_DIR || path.resolve(here, '../dist-web-shots');
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const errs = [];
for (const scheme of ['light', 'dark']) {
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 1, colorScheme: scheme });
  p.on('pageerror', (e) => errs.push(String(e)));
  const click = async (id) => { await p.locator(`[data-testid="${id}"]:visible`).first().click({ timeout: 8000 }); await p.waitForTimeout(350); };
  await p.goto(base);
  await p.waitForTimeout(1500);
  await p.getByTestId('name-input').fill('בן');
  await click('onb-next');
  await click('gender-m'); await click('onb-next');
  await click('reading-good'); await click('onb-next');
  await click('goal-10'); await click('onb-next'); await click('onb-skip-reminder');
  await p.waitForTimeout(1500);
  await p.goto(base + 'learn');
  await p.waitForTimeout(2500);
  // Learn scrolls itself to the current lesson; shoot that view, then the top with the Continue hero.
  await p.screenshot({ path: `${out}/learn-${scheme}.png` });
  await p.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 20 && getComputedStyle(el).overflowY !== 'visible') el.scrollTop = 0; });
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${out}/learn-${scheme}-top.png` });
  // Profile and Settings scroll inside the page; a tall viewport shows each in one picture.
  await p.setViewportSize({ width: 393, height: 2400 });
  await click('tab-profile'); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/profile-${scheme}.png` });
  await click('profile-settings'); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${out}/settings-${scheme}.png` });
  await p.close();
}
await b.close();
server.close();
if (errs.length) { console.log('page errors:', errs.slice(0, 5)); process.exit(1); }
console.log('Learn, Profile and Settings shots in', out);
