// ADR 0031 §1: the lines a unit being written can reuse without a new take. Lists every utterance of the units before
// it that has a shipped clip, by voice (from u27 each character has its own, so reuse works within a character): a line
// with the same text, heTranslit and speaker plays that clip.
//
//   node --experimental-strip-types --no-warnings tools/tts-eleven/reuse.mjs <unit> [--speaker samira] [--min-words 3] [--out <file>]
//     (after pnpm build-content) -> tts-samples/reuse-<unit>.tsv: voice, words, ar, heTranslit, key, first source.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { lineClip } from '../../packages/core/src/tts/ttsKey.ts';
import { unitOfSource } from '../tts-azure/eleven-only.mjs';
import { coursePath, mp3Dir } from '../tts-azure/paths.mjs';
import { createWalker } from '../tts-azure/walk.mjs';

const unitNumber = (id) => (/^u(\d+)$/.test(id ?? '') ? Number(id.slice(1)) : undefined);

/**
 * @param course compiled course.json
 * @param unit the unit being written (`u34`); it need not be in the course yet
 * @param have keys with an mp3
 * @returns rows `{ voice, ar, heTranslit, key, source }`, voice = a character id or the gender voice (`m` / `f`), of
 *   clips a unit before `unit` plays; sorted by voice, then longest first
 */
export function reusable(course, unit, have) {
  const before = unitNumber(unit);
  if (before === undefined) throw new Error(`reuse wants a unit id like u34, got ${unit}`);
  const rows = new Map();
  createWalker(course, (learner, text, source, voice) => {
    const n = unitNumber(unitOfSource(source, course.lexicon));
    if (n === undefined || n >= before) return;
    const clip = lineClip(text, learner, voice);
    if (!clip.ttsText.trim() || rows.has(clip.key) || !have.has(clip.key)) return;
    const ar = (text.byGender?.[learner]?.ar ?? text.ar).split(' / ')[0].replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    const gender = voice.characterId ? undefined : clip.voice.includes('Layla') ? 'f' : 'm';
    rows.set(clip.key, { voice: voice.characterId ?? gender, ar, heTranslit: clip.heTranslit, key: clip.key, source });
  }).course();
  const words = (r) => r.ar.split(/\s+/).length;
  return [...rows.values()].sort((a, b) => a.voice.localeCompare(b.voice) || words(b) - words(a) || a.ar.localeCompare(b.ar));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i < 0 ? undefined : args[i + 1];
  };
  const unit = args[0];
  const have = new Set(readdirSync(mp3Dir).filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n)).map((n) => n.slice(0, 16)));
  const minWords = Number(opt('min-words') ?? 1);
  const rows = reusable(JSON.parse(readFileSync(coursePath, 'utf8')), unit, have).filter(
    (r) => (!opt('speaker') || r.voice === opt('speaker')) && r.ar.split(/\s+/).length >= minWords,
  );
  const out = opt('out') ?? `tts-samples/reuse-${unit}.tsv`;
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, ['voice\twords\tar\theTranslit\tkey\tsource', ...rows.map((r) => [r.voice, r.ar.split(/\s+/).length, r.ar, r.heTranslit, r.key, r.source].join('\t'))].join('\n') + '\n');
  const by = {};
  for (const r of rows) by[r.voice] = (by[r.voice] ?? 0) + 1;
  console.log(`${rows.length} reusable lines -> ${out}`);
  console.log(Object.entries(by).map(([v, n]) => `${v}: ${n}`).join(', '));
}
