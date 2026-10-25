// `pnpm --filter @app/mobile e2e:web`: plays the course (course.web.mjs) for masculine and feminine address at the same
// time, each in its own Chromium, with its screenshots in e2e-shots/m and e2e-shots/f. Needs a web export (export:web).
//   E2E_UNITS=u01,u02     only these units (passed on to course.web.mjs)
//   E2E_CHANGED=1         only the units this branch changed against origin/main (E2E_CHANGED=<ref> for another base):
//                         committed, staged, unstaged and untracked files. A change to anything the whole app is built
//                         from (app code, packages, lexicon, course.yaml, audio, this script) plays the whole course;
//                         docs, tests, backend and tools other than build-packs play nothing.
//   E2E_GENDERS=f         only one address; E2E_SERIAL=1 plays them one after the other (a slow machine)
//   E2E_SHARDS=3          also splits the units into 3 groups played at the same time (2 x 3 browsers; the first group
//                         walks the Learn path, the others open their lessons by URL)
//   E2E_DRY=1             prints what would be played and exits
// Everything else (G is set here; CHROMIUM_PATH, SCHEME, SHOT_KINDS, E2E_LESSONS, ...) goes to course.web.mjs unchanged.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');

const git = (...args) => {
  const r = spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr.trim()}`);
  return r.stdout.split('\n').map((l) => l.trim()).filter(Boolean);
};

/** What a changed file means for the course e2e: a unit to play, the whole course, or nothing. */
function classify(file) {
  const unit = /^content\/units\/(u\d+)[^/]*\//.exec(file);
  if (unit) return { unit: unit[1] };
  if (/\.test\.(ts|tsx|mjs|js)$/.test(file) || /(^|\/)__tests__\//.test(file)) return 'none';
  if (/\.md$/.test(file) || /(^|\/)(turbo\.json|\.gitignore)$/.test(file)) return 'none';
  if (/^(docs|delegation|backend|\.github|\.claude)\//.test(file)) return 'none';
  if (/^content\/(reference|lint)\//.test(file)) return 'none'; // read by the validator only
  if (/^tools\//.test(file) && !/^tools\/build-packs\/src\//.test(file)) return 'none';
  if (/^apps\/mobile\/e2e\//.test(file) && !/^apps\/mobile\/e2e\/(course\.web\.mjs|run\.mjs|lib\/)/.test(file)) return 'none';
  return 'all';
}

function changedUnits(base) {
  const mergeBase = git('merge-base', 'HEAD', base)[0];
  const files = [...new Set([...git('diff', '--name-only', mergeBase), ...git('ls-files', '--others', '--exclude-standard')])];
  const units = new Set();
  for (const f of files) {
    const c = classify(f);
    if (c === 'all') return { all: true, reason: f, files: files.length };
    if (c !== 'none') units.add(c.unit);
  }
  return { all: false, units: [...units].sort(), files: files.length };
}

const env = { ...process.env };
if (process.env.E2E_CHANGED && !process.env.E2E_UNITS) {
  const base = process.env.E2E_CHANGED === '1' ? 'origin/main' : process.env.E2E_CHANGED;
  const c = changedUnits(base);
  if (c.all) console.log(`e2e: ${c.reason} changed (against ${base}), so the whole course is played`);
  else if (!c.units.length) {
    console.log(`e2e: none of the ${c.files} changed files (against ${base}) is played by the course e2e; nothing to run`);
    process.exit(0);
  } else {
    console.log(`e2e: units changed against ${base}: ${c.units.join(', ')}`);
    env.E2E_UNITS = c.units.join(',');
  }
}

const genders = (process.env.E2E_GENDERS || 'm,f').split(',').map((g) => g.trim()).filter(Boolean);
const shotsRoot = path.resolve(process.env.SHOTS_DIR || path.resolve(here, '../e2e-shots'));

// E2E_SHARDS=n: the units in n consecutive groups of about equal lessons, each group its own browser per address. The
// first group starts at the course's first unit and walks the Learn path; the others are opened by URL.
function shards(n) {
  if (n <= 1 || process.env.E2E_LESSONS) return [env.E2E_UNITS];
  const course = JSON.parse(fs.readFileSync(path.join(repoRoot, 'generated/content/course.json'), 'utf8'));
  const only = (env.E2E_UNITS || '').split(',').map((x) => x.trim()).filter(Boolean);
  const units = only.length ? course.units.filter((u) => only.includes(u.id)) : course.units;
  const weight = (u) => u.lessonsData.length + (u.checkpoint ? 1 : 0);
  const total = units.reduce((a, u) => a + weight(u), 0);
  const groups = [[]];
  let acc = 0;
  for (const u of units) {
    if (groups.at(-1).length && acc >= (total * groups.length) / n && groups.length < n) groups.push([]);
    groups.at(-1).push(u.id);
    acc += weight(u);
  }
  return groups.map((g) => g.join(','));
}

const groups = shards(Number(process.env.E2E_SHARDS || 1));
const runs = groups.flatMap((units, i) => genders.map((G) => ({ G, units, name: groups.length > 1 ? `${G}${i + 1}` : G })));

function play({ G, units, name }) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(here, 'course.web.mjs')], {
      env: { ...env, G, SHOTS_DIR: path.join(shotsRoot, name), ...(units ? { E2E_UNITS: units } : {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const prefix = runs.length > 1 ? `[${name}] ` : '';
    if (groups.length > 1) console.log(`${prefix}${units}`);
    for (const stream of [child.stdout, child.stderr]) readline.createInterface({ input: stream }).on('line', (l) => console.log(prefix + l));
    child.on('close', (code) => resolve({ name, code: code ?? 1 }));
  });
}

if (process.env.E2E_DRY === '1') {
  for (const r of runs) console.log(`e2e (dry): ${r.name} plays ${r.units || 'the whole course'}`);
  process.exit(0);
}

const t0 = Date.now();
const results = [];
if (process.env.E2E_SERIAL === '1') for (const r of runs) results.push(await play(r));
else results.push(...(await Promise.all(runs.map(play))));
const failed = results.filter((r) => r.code !== 0);
console.log(`e2e: ${results.map((r) => `${r.name} ${r.code === 0 ? 'passed' : 'FAILED'}`).join(', ')} in ${Math.round((Date.now() - t0) / 1000)}s`);
process.exit(failed.length ? 1 : 0);
