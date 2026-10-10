#!/usr/bin/env node
// Puts Sofelia takes into the app in place of the Azure clips of the same key.
//   node tools/tts-sofelia/apply.mjs tts-samples/sofelia-u15l5 [--dry]
// Reads report.json and run<N>/<key>.mp3 from the sample folder (the notebook writes both), picks one take per line and
// copies it to apps/mobile/assets/audio/tts/<key>.mp3. Writes the list of replaced keys to
// tools/tts-sofelia/applied/<folder>.json, so it is known which clips are Sofelia and they can be reverted.
// Rule (docs/plans/2026-10-sofelia-tts.md §6): only lines of MIN_WORDS words or more; only takes that pass the check
// (score >= MIN_SCORE, no extra words); the best-scoring take, the earliest run on a tie. Everything else stays Azure.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';

const MIN_WORDS = 3;
const MIN_SCORE = 0.85;
const dir = (process.argv[2] ?? '').replace(/[\/]+$/, '');
const dry = process.argv.includes('--dry');
if (!dir) { console.error('usage: node tools/tts-sofelia/apply.mjs <sample folder> [--dry]'); process.exit(2); }
const clips = 'apps/mobile/assets/audio/tts';
const report = JSON.parse(await readFile(join(dir, 'report.json'), 'utf8'));
const good = (x) => x.ok && x.score >= MIN_SCORE && x.extra_words === 0;
const byKey = new Map();
for (const r of report) (byKey.get(r.key) ?? byKey.set(r.key, []).get(r.key)).push(r);

const applied = [];
const skipped = { short: 0, noPassingTake: 0, noMp3: 0, noAzureClip: 0 };
for (const [key, takes] of byKey) {
  if (takes[0].ar.trim().split(/\s+/).length < MIN_WORDS) { skipped.short++; continue; }
  const best = takes.filter(good).sort((a, b) => b.score - a.score || a.run - b.run)[0];
  if (!best) { skipped.noPassingTake++; continue; }
  const src = [join(dir, `run${best.run}`, `${key}.mp3`), join(dir, 'mp3', `${key}.mp3`)].find(existsSync);
  if (!src) { skipped.noMp3++; continue; }
  if (!existsSync(join(clips, `${key}.mp3`))) { skipped.noAzureClip++; continue; } // the key is not played by the app
  if (!dry) await copyFile(src, join(clips, `${key}.mp3`));
  applied.push({ key, run: best.run, score: best.score, gender: best.gender, ar: best.ar });
}
if (!dry) {
  await mkdir('tools/tts-sofelia/applied', { recursive: true });
  await writeFile(join('tools/tts-sofelia/applied', `${basename(dir)}.json`), JSON.stringify(applied, null, 1) + '\n');
}
console.log(`${dry ? 'would replace' : 'replaced'} ${applied.length} clips; kept on Azure:`, skipped);
