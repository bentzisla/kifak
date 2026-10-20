// The one walk over the compiled course that decides which Arabic utterances are playable and in whose voice.
// Shared by tools/tts-azure/manifest.mjs (the whole course) and tools/tts-eleven/lines.mjs (one lesson), so both
// compute the same clip keys as the app (packages/core/src/tts/ttsKey.ts). Import with
// `node --experimental-strip-types` (Node >= 22.6).
import { dialogueJiimSpeakers, storyVoiceGender, ttsClipFor } from '../../packages/core/src/tts/ttsKey.ts';

export const isArText = (o) => o && typeof o === 'object' && typeof o.ar === 'string' && typeof o.heTranslit === 'string';
const isDialogueLine = (o) => o && typeof o === 'object' && typeof o.speaker === 'string' && isArText(o.text);

/**
 * @param course compiled course.json
 * @param emit (learner: 'm'|'f', text: ArText, source: string, speakerGender: 'm'|'f'|undefined, dialogueJiim: boolean) => void
 * @returns {{ walk(node, source), lexiconItem(id, item), lesson(lesson), course() }}
 */
export function createWalker(course, emit) {
  const genderOf = new Map(course.characters.filter((c) => c.gender === 'm' || c.gender === 'f').map((c) => [c.id, c.gender]));

  function add(text, source) {
    for (const learner of ['m', 'f']) emit(learner, text, source, undefined, false);
  }

  /**
   * A story (ADR 0014): every line, in its speaker's voice (the narrator takes the gender no character has, see
   * storyVoiceGender), and every distractor of a `reply` check, in the voice of the line's speaker.
   */
  function walkStory(story, source) {
    const voiceOf = (sp) => storyVoiceGender(story.lines, sp, (s) => genderOf.get(s));
    for (const learner of ['m', 'f']) {
      const jiim = dialogueJiimSpeakers(story.lines, voiceOf, learner);
      for (const line of story.lines) {
        const sp = line.speaker;
        if (isArText(line.text)) emit(learner, line.text, source, voiceOf(sp), jiim.has(sp));
        if (line.check && line.check.kind === 'reply') {
          for (const d of line.check.distractors ?? []) if (isArText(d)) emit(learner, d, source, voiceOf(sp), jiim.has(sp));
        }
      }
    }
  }

  /**
   * Every ArText anywhere in the course is playable (exercise prompts/answers/options, feedback "correct answer"
   * buttons, grammar examples, lexicon). Dialogue lines ({speaker, text}) of a character use that character's voice.
   */
  function walk(node, source) {
    if (node && typeof node === 'object' && !Array.isArray(node) && node.kind === 'story' && Array.isArray(node.lines)) return walkStory(node, source);
    if (Array.isArray(node)) {
      // One dialogue (an array of lines): a male character with a ج line speaks ALL his lines with Rami, per learner gender.
      if (node.length > 0 && node.every(isDialogueLine)) {
        const jiim = {};
        for (const learner of ['m', 'f']) jiim[learner] = dialogueJiimSpeakers(node, (sp) => genderOf.get(sp), learner);
        for (const line of node) {
          for (const learner of ['m', 'f']) {
            const sp = line.speaker;
            emit(learner, line.text, source, genderOf.get(sp), jiim[learner].has(sp));
          }
          for (const [k, v] of Object.entries(line)) if (k !== 'text' && k !== 'speaker') walk(v, source);
        }
        return;
      }
      return node.forEach((x) => walk(x, source));
    }
    if (!node || typeof node !== 'object') return;
    if (isArText(node)) return add(node, source);
    if (typeof node.speaker === 'string' && isArText(node.text)) {
      for (const learner of ['m', 'f']) emit(learner, node.text, source, genderOf.get(node.speaker), false); // lone line outside a dialogue array
      for (const [k, v] of Object.entries(node)) if (k !== 'text' && k !== 'speaker') walk(v, source);
      return;
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'alsoAccept') walk(v, source); // accepted variants are never played
  }

  const lexiconItem = (id, item) => walk(item.text, `lexicon:${id}`);
  const lesson = (l) => (l.exercises ?? []).forEach((ex, i) => walk(ex, `${l.id}#${i}:${ex.kind}`));

  return {
    walk,
    lexiconItem,
    lesson,
    /** The whole course: lexicon, then per unit its grammar tip, checkpoint and every lesson. */
    course() {
      for (const [id, item] of Object.entries(course.lexicon)) lexiconItem(id, item);
      for (const unit of course.units) {
        walk(unit.grammarTip, `${unit.id}:grammarTip`);
        walk(unit.checkpoint, `${unit.id}:checkpoint`);
        for (const l of Object.values(unit.lessonsData ?? {})) lesson(l);
      }
    },
  };
}

/**
 * The rows of tools/tts-azure/manifest.json for a compiled course: one per clip key, `{ key, voice, ttsText, heTranslit,
 * sources }` sorted by key, `sources` sorted. manifest.mjs writes them; the ElevenLabs gate test recomputes them.
 */
export function buildManifest(course) {
  const rows = new Map();
  createWalker(course, (learner, text, source, speakerGender, dialogueJiim) => {
    const clip = ttsClipFor(text, learner, speakerGender, dialogueJiim);
    if (!clip.ttsText.trim()) return;
    let row = rows.get(clip.key);
    if (!row) rows.set(clip.key, (row = { key: clip.key, voice: clip.voice, ttsText: clip.ttsText, heTranslit: clip.heTranslit, sources: new Set() }));
    row.sources.add(source);
  }).course();
  return [...rows.values()]
    .map((r) => ({ ...r, sources: [...r.sources].sort() }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
