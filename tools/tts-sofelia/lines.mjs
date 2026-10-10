// Lists every playable utterance of one lesson with its plain Arabic, the voice gender and the Azure clip key.
// Usage: node --experimental-strip-types --no-warnings tools/tts-sofelia/lines.mjs u15.l5   (after pnpm build-content)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';
const LESSON = process.argv[2] ?? 'u15.l5';
const course = JSON.parse(await readFile('generated/content/course.json', 'utf8'));
const genderOf = new Map(course.characters.filter((c) => c.gender === 'm' || c.gender === 'f').map((c) => [c.id, c.gender]));
const isArText = (o) => o && typeof o === 'object' && typeof o.ar === 'string' && typeof o.heTranslit === 'string';
const rows = new Map();
function add(text, speakerGender) {
  for (const learner of ['m', 'f']) {
    const clip = ttsClipFor(text, learner, speakerGender);
    if (!clip.ttsText.trim() || rows.has(clip.key)) continue;
    const ar = (text.byGender?.[learner]?.ar ?? text.ar).split(' / ')[0].replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    rows.set(clip.key, { key: clip.key, gender: clip.voice.includes('Layla') ? 'f' : 'm', ar, heTranslit: clip.heTranslit });
  }
}
function walk(node) {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== 'object') return;
  if (isArText(node)) return add(node);
  if (typeof node.speaker === 'string' && isArText(node.text)) {
    add(node.text, genderOf.get(node.speaker));
    for (const [k, v] of Object.entries(node)) if (k !== 'text' && k !== 'speaker') walk(v);
    return;
  }
  for (const [k, v] of Object.entries(node)) if (k !== 'alsoAccept') walk(v);
}
const unit = course.units.find((u) => LESSON.startsWith(u.id + '.'));
const lesson = Object.values(unit.lessonsData).find((l) => l.id === LESSON);
for (const id of lesson.newItems ?? []) if (course.lexicon[id]) walk(course.lexicon[id].text);
walk(lesson.exercises);
const out = [...rows.values()];
await mkdir('tts-samples/sofelia-' + LESSON.replace('.', ''), { recursive: true });
await writeFile('tts-samples/sofelia-' + LESSON.replace('.', '') + '/lines.json', JSON.stringify(out, null, 1));
console.log(out.length, 'lines;', out.filter((r) => r.gender === 'f').length, 'female;', out.filter((r) => !/\s/.test(r.ar)).length, 'single words');
