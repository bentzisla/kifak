// Lists every playable utterance of one lesson (or, given a unit id, of the whole unit: its lessons, grammar tip and
// checkpoint) with its plain Arabic, the voice gender and the clip key -> tts-samples/eleven-<lesson>/lines.json, the
// input of pilot.mjs, retake.mjs and apply.mjs. A lesson brings the intro-card clips of the items it introduces.
// The utterances and keys come from the same walk as tools/tts-azure/manifest.mjs (tools/tts-azure/walk.mjs), so a
// key here is the key of the clip the app plays: dialogueJiim speakers and story voices included. A unit lists exactly
// the manifest rows with a source in that unit (lines.test.mjs).
// Usage: node --experimental-strip-types --no-warnings tools/tts-eleven/lines.mjs u15.l5   (after pnpm build-content)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';
import { coursePath } from '../tts-azure/paths.mjs';
import { createWalker } from '../tts-azure/walk.mjs';
import { unitOfSource } from '../tts-azure/eleven-only.mjs';

/**
 * @param course compiled course.json
 * @param target a lesson id (`u15.l5`) or a unit id (`u17`)
 * @returns rows `{ key, gender, ar, heTranslit }`, the first learner gender that makes a key wins
 */
export function buildLines(course, target) {
  const unit = course.units.find((u) => target === u.id || target.startsWith(`${u.id}.`));
  if (!unit) throw new Error(`no unit for ${target}`);
  const lessons = Object.values(unit.lessonsData ?? {}).filter((l) => l.id === target || target === unit.id);
  if (lessons.length === 0) throw new Error(`no lesson ${target}`);

  const rows = new Map();
  const walker = createWalker(course, (learner, text, _source, speakerGender, dialogueJiim) => {
    const clip = ttsClipFor(text, learner, speakerGender, dialogueJiim);
    if (!clip.ttsText.trim() || rows.has(clip.key)) return;
    const ar = (text.byGender?.[learner]?.ar ?? text.ar).split(' / ')[0].replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
    rows.set(clip.key, { key: clip.key, gender: clip.voice.includes('Layla') ? 'f' : 'm', ar, heTranslit: clip.heTranslit });
  });
  const items = Object.values(course.lexicon);
  for (const lesson of lessons) {
    // The intro-card clips: the lesson's newItems and any item whose introducedIn is this lesson.
    const introduced = new Set([...(lesson.newItems ?? []), ...items.filter((i) => i.introducedIn === lesson.id).map((i) => i.id)]);
    for (const id of introduced) if (course.lexicon[id]) walker.lexiconItem(id, course.lexicon[id]);
    walker.lesson(lesson);
  }
  if (target === unit.id) {
    // Items the unit introduces outside its lessons, then what belongs to the unit itself.
    for (const item of items) if (unitOfSource(`lexicon:${item.id}`, course.lexicon) === unit.id) walker.lexiconItem(item.id, item);
    walker.walk(unit.grammarTip, `${unit.id}:grammarTip`);
    walker.walk(unit.checkpoint, `${unit.id}:checkpoint`);
  }
  return [...rows.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2] ?? 'u15.l5';
  const course = JSON.parse(await readFile(coursePath, 'utf8'));
  const out = buildLines(course, target);
  const dir = `tts-samples/eleven-${target.replace('.', '')}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/lines.json`, JSON.stringify(out, null, 1));
  console.log(out.length, 'lines;', out.filter((r) => r.gender === 'f').length, 'female;', out.filter((r) => !/\s/.test(r.ar)).length, 'single words');
}
