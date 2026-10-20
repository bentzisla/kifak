// lines.mjs <unit> lists exactly the clips the manifest gives that unit (lessons, intro cards of its new items, stories,
// dialogues, grammar tip, checkpoint), so a unit moved to ElevenLabs leaves no clip behind on Azure.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { coursePath } from '../tts-azure/paths.mjs';
import { buildManifest } from '../tts-azure/walk.mjs';
import { rowUnits } from '../tts-azure/eleven-only.mjs';
import { buildLines } from './lines.mjs';

const skip = !existsSync(coursePath) && 'run pnpm build-content first';

test('lines.mjs <unit> = the manifest rows with a source in that unit, for every unit', { skip }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const manifest = buildManifest(course);
  for (const unit of course.units) {
    const expected = manifest.filter((r) => rowUnits(r, course.lexicon).has(unit.id)).map((r) => r.key).sort();
    const listed = buildLines(course, unit.id).map((r) => r.key).sort();
    assert.deepEqual(listed, expected, unit.id);
  }
});

test('lines.mjs <lesson> includes the intro-card clip of every item the lesson introduces', { skip }, () => {
  const course = JSON.parse(readFileSync(coursePath, 'utf8'));
  const manifest = buildManifest(course);
  for (const unit of course.units) {
    for (const lesson of Object.values(unit.lessonsData ?? {})) {
      const listed = new Set(buildLines(course, lesson.id).map((r) => r.key));
      const intro = manifest.filter((r) => r.sources.some((s) => s.startsWith('lexicon:') && course.lexicon[s.slice(8)]?.introducedIn === lesson.id));
      assert.deepEqual(intro.filter((r) => !listed.has(r.key)).map((r) => r.key), [], lesson.id);
    }
  }
});
