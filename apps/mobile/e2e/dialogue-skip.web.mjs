// A dialogue never moves on by itself (learner report u24.l5, 2026-10-20): after "I can't speak now" on a learner speak
// line, that line and every later speak line show their text marked as skipped and wait for "הבא" (`dialogue-next`).
// Plays the dialogue of the last lesson whose dialogue has two or more speak lines (checkpoints have none since their speak turns became
// say lines, ADR 0021 §4 amended 2026-10-25); the exercises before it are answered right. Usage: pnpm --filter @app/mobile e2e:dialogue-skip (after export:web).
import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectErrors, createHarness, loadCourse, serveDist } from './lib/harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const course = loadCourse(here);
// Two or more speak lines and no say line (a say line is typed after the skip, which this script does not test).
const fits = (e) => e.kind === 'dialogue' && e.lines.filter((x) => x.userTask === 'speak').length >= 2 && !e.lines.some((x) => x.userTask === 'say');
const lesson = course.units.flatMap((u) => u.lessonsData).findLast((l) => l.exercises.some(fits));
const di = lesson.exercises.findIndex(fits);
const { server, base } = serveDist(here);
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await b.newPage({ viewport: { width: 400, height: 860 } });
await p.addInitScript(() => { window.__E2E_PLAIN__ = true; });
const errs = collectErrors(p);
const problems = [];
const die = (msg) => { problems.push(msg); };
const h = createHarness({ page: p, course, G: 'm', shotsDir: path.resolve(here, '../e2e-shots'), shotPrefix: 'dialogue-skip', die });
const count = (sel) => p.locator(sel).count();
const visible = (id) => count(`[data-testid="${id}"]:visible`);

await p.goto(base); await p.waitForTimeout(2500);
await h.onboard();
await p.goto(base + 'lesson/' + lesson.id); await p.waitForTimeout(2500);
for (let ei = 0; ei < di; ei++) await h.playExercise(lesson, ei, lesson.exercises[ei]);

const lines = lesson.exercises[di].lines;
const speakAt = lines.map((l, i) => (l.userTask === 'speak' ? i : -1)).filter((i) => i >= 0);
const checked = new Set();
for (let step = 0; step < 200; step++) {
  if (await visible('cant-speak')) { await p.locator('[data-testid="cant-speak"]:visible').first().click(); await p.waitForTimeout(300); }
  const shown = await count('[data-testid^="dialogue-turn-"]');
  const i = shown - 1;
  if (speakAt.includes(i) && !checked.has(i) && (await count(`[data-testid="dialogue-skipped-${i}"]`))) {
    // The skipped line must still be the last one after a pause: nothing typed or added while "הבא" is not pressed.
    await p.waitForTimeout(1500);
    if ((await count('[data-testid^="dialogue-turn-"]')) !== shown || (await count('[data-testid="dialogue-typing"]'))) die(`line ${i} moved on without "הבא"`);
    if (!(await visible('dialogue-next'))) die(`line ${i}: no "הבא" after the skip`);
    checked.add(i);
  }
  if (await count('[data-testid^="verdict-"]:visible')) break;
  if (await visible('option-0')) { await p.locator('[data-testid^="option-"]:visible').first().click(); continue; }
  const next = p.locator('[data-testid="dialogue-next"]:visible').first();
  if (await next.count()) await next.click({ timeout: 2000 }).catch(() => {});
  else if (await visible('line-check')) {
    // After "I can't speak now" a say line (ADR 0021) is typed; a tile_build line is built.
    if (lines[i].userTask === 'say') { const inp = p.getByTestId('typing-input'); if ((await inp.getAttribute('placeholder')) !== 'הקלדה בערבית') await h.click('mode-toggle'); await inp.fill(h.rg(lines[i].text).ar); await p.waitForTimeout(300); }
    else await h.tiles(h.rg(lines[i].text).ar);
    await h.click('line-check');
  }
  await p.waitForTimeout(300);
}
if (checked.size < speakAt.length) die(`only ${checked.size} of ${speakAt.length} speak lines were seen skipped`);
if (errs.length) die('console errors: ' + errs.slice(0, 3).join(' | '));
console.log(problems.length ? 'FAIL\n' + problems.join('\n') : `OK: ${checked.size} skipped speak line(s) waited for "הבא"`);
await b.close(); server.close();
process.exit(problems.length ? 1 : 0);
