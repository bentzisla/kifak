// Every item a review, warm-up, review step or section refresh can generate an exercise for plays a clip that exists,
// and the same clip as the item's own intro card: both use `ttsClipFor(item.text, learner gender)` (no speaker). In a unit
// whose audio is ElevenLabs (an `applied/*.json` list), that clip is the ElevenLabs one, never the Azure fallback.
// Learner report 2026-10-19 ("the audio in this review was MSA"): this pins it for the whole course.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';
import { coursePath, mp3Dir } from '../tts-azure/paths.mjs';

const applied = new Map();
for (const f of readdirSync(new URL('./applied', import.meta.url))) {
  for (const row of JSON.parse(readFileSync(new URL(`./applied/${f}`, import.meta.url), 'utf8'))) applied.set(row.key, f);
}
/** Units whose every line is ElevenLabs (`eleven-uNN.json`; a lesson-only file such as `eleven-u15l5.json` is not a whole unit). */
const elevenUnits = new Set([...applied.values()].map((f) => /^eleven-(u\d+)\.json$/.exec(f)?.[1]).filter(Boolean));

test('every generated-review item plays an existing clip, ElevenLabs in an ElevenLabs unit', { skip: !existsSync(coursePath) && 'run pnpm build-content first' }, () => {
  const bundle = JSON.parse(readFileSync(coursePath, 'utf8'));
  const onDisk = new Set(readdirSync(mp3Dir).map((f) => f.slice(0, 16)));
  const missing = [];
  const azure = [];
  for (const item of Object.values(bundle.lexicon)) {
    // The items a review can generate an exercise for (`isReviewableItem`): words and chunks without a blank.
    if ((item.kind !== 'word' && item.kind !== 'chunk') || item.text.ar.includes('___')) continue;
    const unit = String(item.introducedIn ?? '').split('.')[0];
    for (const gender of ['m', 'f']) {
      const { key, ttsText } = ttsClipFor(item.text, gender);
      if (!onDisk.has(key)) missing.push(`${item.id} (${gender}) ${ttsText}`);
      else if (elevenUnits.has(unit) && !applied.has(key)) azure.push(`${item.id} (${gender}) ${ttsText}`);
    }
  }
  assert.deepEqual(missing, [], 'items with no clip (silent in a review)');
  assert.deepEqual(azure, [], 'items of an ElevenLabs unit that would play the Azure fallback');
});
