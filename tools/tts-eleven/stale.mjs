// Takes Ben has not heard yet whose text, made today, would be different: a fix in respell.json or text.mjs came after
// the take, so he would hear an error that is already solved (Ben, 2026-12-02: "a mistake already found must be fixed
// in the takes I have not heard, so I don't hear it again in the next units"). Run it before every listening page and
// make the stale lines again first.
//
//   node tools/tts-eleven/stale.mjs <unit> [<unit> ...] [--write] [--keys]
//
// For each unit it reads tts-samples/eleven-<unit>/lines.json (lines.mjs makes it) and every take under
// wip-takes/<unit>/ (pilot.mjs folders by their sent.json, retake.mjs folders by their takes-*.json logs; not voices-*).
// A line is left out when it has an applied clip, a legacy Azure clip, or is listed in wip-takes/<unit>/heard.json
// (the keys Ben heard on a page, kept or marked: a marked line goes on through retakes and his pick). Of the rest, a
// line is stale when its newest take's text is not the text its own options make today, with today's respell.json and
// rules: the options the take records (`opts`, since 2026-12-02), else the set of options that reproduces the most
// texts of its folder. A stale line is made again with those same options, so only the fix changes. --write saves the
// stale lines to wip-takes/<unit>/lines-stale.json, with the options to make them, for pilot.mjs or retake.mjs; --keys
// prints them.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeTextOf, STANDARD_ARGS, textOptions } from './text.mjs';
import { loadApplied } from '../tts-azure/eleven-only.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

/** The newest take per key: `at` when the take records it, else the time of its folder. */
export function newestTakes(takes) {
  const newest = new Map();
  for (const t of takes) {
    const cur = newest.get(t.key);
    if (!cur || t.at > cur.at) newest.set(t.key, t);
  }
  return newest;
}

/**
 * The lines whose newest take was sent with another text than its options give now (`textOf(line, take)`); lines with
 * no take are counted.
 */
export function staleLines(lines, takes, textOf, exclude = new Set()) {
  const newest = newestTakes(takes);
  const seen = new Set();
  const stale = [];
  let open = 0;
  let noTake = 0;
  for (const line of lines) {
    if (seen.has(line.key) || exclude.has(line.key)) continue;
    seen.add(line.key);
    open += 1;
    const take = newest.get(line.key);
    if (!take) {
      noTake += 1;
      continue;
    }
    const now = textOf(line, take).text;
    if (take.text !== now) stale.push({ line, then: take.text, now, from: take.where, opts: take.opts });
  }
  return { open, noTake, stale };
}

const folderTime = (dir) => {
  try {
    const t = execFileSync('git', ['log', '-1', '--format=%cI', '--', dir], { cwd: repo, encoding: 'utf8' }).trim();
    if (t) return t;
  } catch {
    // not a git checkout: fall back to the file time
  }
  return statSync(dir).mtime.toISOString();
};

/** Every take under wip-takes/<unit>, with its text and time. */
export function unitTakes(unit, root = join(repo, 'wip-takes')) {
  const base = join(root, unit);
  if (!existsSync(base)) return [];
  const takes = [];
  for (const name of readdirSync(base).sort()) {
    const dir = join(base, name);
    if (name.startsWith('voices-') || !statSync(dir).isDirectory()) continue;
    const when = folderTime(dir);
    const files = readdirSync(dir);
    if (files.includes('sent.json')) {
      for (const [key, s] of Object.entries(JSON.parse(readFileSync(join(dir, 'sent.json'), 'utf8')))) {
        if (existsSync(join(dir, `${key}.mp3`))) takes.push({ key, text: s.text, at: s.at ?? when, where: `${name}/${key}.mp3`, folder: name, opts: s.opts });
      }
    }
    for (const log of files.filter((f) => /^takes-\d+\.json$/.test(f))) {
      for (const t of JSON.parse(readFileSync(join(dir, log), 'utf8'))) {
        if (existsSync(join(dir, t.file))) takes.push({ key: t.key, text: t.text, at: t.at ?? when, where: `${name}/${t.file}`, folder: name, opts: t.opts });
      }
    }
  }
  return takes;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const units = args.filter((a) => !a.startsWith('--'));
  if (!units.length) throw new Error('usage: stale.mjs <unit> [<unit> ...] [--write] [--keys]');
  const stdOpt = (name) => {
    const i = STANDARD_ARGS.indexOf(`--${name}`);
    return i < 0 ? undefined : join(repo, STANDARD_ARGS[i + 1]);
  };
  const respell = textOptions(STANDARD_ARGS, stdOpt).respell;
  // The option sets the folders were made with, oldest first (README history); a folder without `opts` gets the one
  // that reproduces most of its texts.
  const SETS = [
    { qaf: true, imala: true },
    { qaf: true, imala: true, rules: true },
    { qaf: true, imala: true, rules: true, vowel: true },
    { qaf: true, imala: true, rules: true, vowel: true, tha: true },
  ].map((o) => ({ ...o, respell: true }));
  const makers = new Map();
  const maker = (o) => {
    const id = JSON.stringify(o);
    if (!makers.has(id)) makers.set(id, makeTextOf({ ...o, respell: o.respell ? respell : [] }));
    return makers.get(id);
  };
  const inferred = new Map();
  const inferFolder = (unit, folder, takes, lineByKey) => {
    const id = `${unit}/${folder}`;
    if (inferred.has(id)) return inferred.get(id);
    const mine = takes.filter((t) => t.folder === folder && lineByKey.has(t.key));
    let best = SETS[SETS.length - 1];
    let bestHits = -1;
    for (const o of SETS) {
      const hits = mine.filter((t) => maker(o)(lineByKey.get(t.key)).text === t.text).length;
      if (hits > bestHits) [best, bestHits] = [o, hits];
    }
    inferred.set(id, best);
    return best;
  };
  const applied = loadApplied();
  const legacy = new Set(JSON.parse(readFileSync(join(repo, 'tools/tts-azure/azure-legacy.json'), 'utf8')).keys);
  let total = 0;
  for (const unit of units) {
    const linesPath = join(repo, `tts-samples/eleven-${unit}/lines.json`);
    if (!existsSync(linesPath)) throw new Error(`${linesPath} is missing: run lines.mjs ${unit} first`);
    const lines = JSON.parse(readFileSync(linesPath, 'utf8')).filter((l) => !/[A-Za-z0-9]/.test(l.ar));
    const heardPath = join(repo, `wip-takes/${unit}/heard.json`);
    const heard = existsSync(heardPath) ? JSON.parse(readFileSync(heardPath, 'utf8')) : [];
    const exclude = new Set([...applied.keys(), ...legacy, ...heard]);
    const takes = unitTakes(unit);
    const lineByKey = new Map(lines.map((l) => [l.key, l]));
    const textOf = (line, take) => {
      if (take.opts === 'custom') return { text: take.text };
      const o = take.opts ?? inferFolder(unit, take.folder, takes, lineByKey);
      return maker(o)(line);
    };
    const { open, noTake, stale } = staleLines(lines, takes, textOf, exclude);
    const chars = stale.reduce((n, s) => n + s.now.length, 0);
    total += stale.length;
    console.log(`${unit}: ${open} lines not heard yet, ${noTake} with no take, ${stale.length} stale (${chars} characters to make again)`);
    if (args.includes('--keys')) for (const s of stale) console.log(`  ${s.line.key}  ${s.from}  ${s.then}  ->  ${s.now}`);
    if (args.includes('--write')) {
      const opts = (s) => s.opts ?? inferFolder(unit, s.from.split('/')[0], takes, lineByKey);
      writeFileSync(
        join(repo, `wip-takes/${unit}/lines-stale.json`),
        JSON.stringify(stale.map((s) => ({ ...s.line, makeWith: opts(s) })), null, 1) + '\n',
      );
    }
  }
  if (units.length > 1) console.log(`${total} stale in all`);
}
