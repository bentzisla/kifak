// Assemble the newest take of every line of a unit that Ben has not heard yet into one folder for page.mjs mark.
// Usage: node /tmp/work/assemble.mjs <unit> <out dir> [--skip k1,k2]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const repo = '/home/user/arabic-duolingo';
const { unitTakes, newestTakes } = await import(join(repo, 'tools/tts-eleven/stale.mjs'));
const { loadApplied } = await import(join(repo, 'tools/tts-azure/eleven-only.mjs'));
const [unit, out] = process.argv.slice(2);
const si = process.argv.indexOf('--skip');
const skip = new Set(si > 0 ? process.argv[si + 1].split(',') : []);
const lines = JSON.parse(readFileSync(join(repo, `tts-samples/eleven-${unit}/lines.json`), 'utf8')).filter((l) => !/[A-Za-z0-9]/.test(l.ar));
const heardPath = join(repo, `wip-takes/${unit}/heard.json`);
const heard = existsSync(heardPath) ? JSON.parse(readFileSync(heardPath, 'utf8')) : [];
const legacy = new Set(JSON.parse(readFileSync(join(repo, 'tools/tts-azure/azure-legacy.json'), 'utf8')).keys);
const exclude = new Set([...loadApplied().keys(), ...legacy, ...heard]);
const takes = unitTakes(unit);
const newest = newestTakes(takes);
// model and voice of each take: sent.json rows and takes-*.json logs
const meta = new Map();
import { readdirSync, statSync } from 'node:fs';
const base = join(repo, 'wip-takes', unit);
for (const name of readdirSync(base)) {
  const dir = join(base, name);
  if (!statSync(dir).isDirectory()) continue;
  const files = readdirSync(dir);
  if (files.includes('sent.json')) for (const [k, s] of Object.entries(JSON.parse(readFileSync(join(dir, 'sent.json'), 'utf8')))) meta.set(`${name}/${k}.mp3`, s);
  for (const log of files.filter((f) => /^takes-\d+\.json$/.test(f))) for (const t of JSON.parse(readFileSync(join(dir, log), 'utf8'))) meta.set(`${name}/${t.file}`, t);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const sent = {}; const open = []; const none = []; const seen = new Set(); const from = {};
for (const l of lines) {
  if (seen.has(l.key) || exclude.has(l.key)) continue;
  seen.add(l.key);
  if (skip.has(l.key)) continue;
  const t = newest.get(l.key);
  if (!t) { none.push(l); continue; }
  copyFileSync(join(base, t.where), join(out, `${l.key}.mp3`));
  const m = meta.get(t.where) ?? {};
  sent[l.key] = { text: t.text, model: m.model, voice: m.voice, from: t.where, at: t.at };
  from[t.folder] = (from[t.folder] ?? 0) + 1;
  open.push(l);
}
writeFileSync(join(out, 'sent.json'), JSON.stringify(sent, null, 1) + '\n');
writeFileSync(join(out, 'lines.json'), JSON.stringify(open, null, 1) + '\n');
console.log(`${unit}: ${open.length} lines assembled, ${none.length} with no take, skipped ${skip.size}`);
console.log(from);
for (const l of none) console.log('  no take:', l.key, l.ar);
