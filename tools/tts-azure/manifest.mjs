#!/usr/bin/env node
// Lists every Arabic utterance the app can play, with its Azure voice and clip key -> tools/tts-azure/manifest.json,
// and regenerates apps/mobile/src/features/audio/ttsAssets.ts from the mp3s present. Needs NO Azure key.
// Run: pnpm build-content && pnpm tts:manifest
//   (= node --experimental-strip-types tools/tts-azure/manifest.mjs; the flag lets it import the shared TypeScript
//    in packages/core/src/tts/ttsKey.ts directly, so the app and this script compute identical keys. Node >= 22.6.)
import { readFile, writeFile } from 'node:fs/promises';
import { coursePath, manifestPath, writeTtsAssets } from './paths.mjs';
import { ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';

let course;
try {
  course = JSON.parse(await readFile(coursePath, 'utf8'));
} catch {
  console.error('generated/content/course.json not found: run `pnpm build-content` first.');
  process.exit(1);
}

const genderOf = new Map(course.characters.filter((c) => c.gender === 'm' || c.gender === 'f').map((c) => [c.id, c.gender]));
const isArText = (o) => o && typeof o === 'object' && typeof o.ar === 'string' && typeof o.heTranslit === 'string';

/** key -> manifest row */
const rows = new Map();
function add(text, source, speakerGender) {
  if (text.ar.includes('___')) return; // frame templates with a blank are never spoken whole
  for (const learner of ['m', 'f']) {
    const clip = ttsClipFor(text, learner, speakerGender);
    if (!clip.ttsText.trim()) continue;
    let row = rows.get(clip.key);
    if (!row) rows.set(clip.key, (row = { key: clip.key, voice: clip.voice, ttsText: clip.ttsText, heTranslit: clip.heTranslit, sources: new Set() }));
    row.sources.add(source);
  }
}

/**
 * Every ArText anywhere in the course is playable (exercise prompts/answers/options, feedback "correct answer"
 * buttons, grammar examples, lexicon). Dialogue lines ({speaker, text}) of a character use that character's voice.
 */
function walk(node, source) {
  if (Array.isArray(node)) return node.forEach((x) => walk(x, source));
  if (!node || typeof node !== 'object') return;
  if (isArText(node)) return add(node, source);
  if (typeof node.speaker === 'string' && isArText(node.text)) {
    add(node.text, source, genderOf.get(node.speaker)); // 'user' -> undefined -> default rule
    for (const [k, v] of Object.entries(node)) if (k !== 'text' && k !== 'speaker') walk(v, source);
    return;
  }
  for (const [k, v] of Object.entries(node)) if (k !== 'alsoAccept') walk(v, source); // accepted variants are never played
}

for (const [id, item] of Object.entries(course.lexicon)) walk(item.text, `lexicon:${id}`);
for (const unit of course.units) {
  walk(unit.grammarTip, `${unit.id}:grammarTip`);
  walk(unit.checkpoint, `${unit.id}:checkpoint`);
  const lessons = unit.lessonsData ?? {};
  for (const lesson of Object.values(lessons)) {
    (lesson.exercises ?? []).forEach((ex, i) => walk(ex, `${lesson.id}#${i}:${ex.kind}`));
  }
}

const manifest = [...rows.values()]
  .map((r) => ({ ...r, sources: [...r.sources].sort() }))
  .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
const byVoice = {};
for (const r of manifest) byVoice[r.voice] = (byVoice[r.voice] ?? 0) + 1;
console.log(`manifest.json: ${manifest.length} utterances`, byVoice);
console.log(`ttsAssets.ts: ${await writeTtsAssets()} mp3 files bundled`);
