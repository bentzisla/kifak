// The one walk over the compiled course that decides which Arabic utterances are playable and in whose voice.
// Shared by tools/tts-azure/manifest.mjs (the whole course) and tools/tts-eleven/lines.mjs (one lesson), so both
// compute the same clip keys as the app (packages/core/src/tts/ttsKey.ts). Import with
// `node --experimental-strip-types` (Node >= 22.6).
import { lineClip, lineVoices, textVoice } from '../../packages/core/src/tts/ttsKey.ts';

export const isArText = (o) => o && typeof o === 'object' && typeof o.ar === 'string' && typeof o.heTranslit === 'string';
const isDialogueLine = (o) => o && typeof o === 'object' && typeof o.speaker === 'string' && isArText(o.text);


/**
 * @param course compiled course.json
 * @param emit (learner: 'm'|'f', text: ArText, source: string, voice: TtsLineVoice, speaker?: string) => void
 *   `voice` is what `lineClip` takes ({ speakerGender?, dialogueJiimVoice, characterId? }); `speaker` is the speaker id
 *   (a character, `narrator` or `user`) of a dialogue or story line.
 * @returns {{ walk(node, source), lexiconItem(id, item), lesson(lesson), course() }}
 *
 * A unit with `characterVoices` (ADR 0015 §1a) voices its characters and story narrators by id: the dialogues and
 * stories under a source of such a unit (`u27.l3#4:dialogue`, `u27:checkpoint`) are walked with that option;
 * `lexicon:` sources never are.
 */
export function createWalker(course, emit) {
  const genderMap = new Map(course.characters.filter((c) => c.gender === 'm' || c.gender === 'f').map((c) => [c.id, c.gender]));
  const genderOf = (s) => genderMap.get(s);
  const characterVoiceUnits = new Set(course.units.filter((u) => u.characterVoices).map((u) => u.id));
  const characterVoices = (source) => characterVoiceUnits.has(/^(?:deep\.)?([ur]\d+)[.:]/.exec(source)?.[1]);

  /**
   * A text outside a dialogue or story (intro cards, prompts, options, a speak_respond question): the learner-gender rule of
   * `ttsClipFor`, or the voice of its `speaker` (core `textVoice`, ADR 0015 §1b; a character's own in a characterVoices unit).
   */
  function add(text, source) {
    const voice = textVoice(text, genderOf, { characterVoices: characterVoices(source) });
    for (const learner of ['m', 'f']) emit(learner, text, source, voice);
  }

  /**
   * A story (ADR 0014): every line, in its speaker's voice (`lineVoices`: the narrator by storyVoiceGender, or
   * `char:narrator`), and every distractor of a `reply` check, in the voice of the line's speaker.
   */
  function walkStory(story, source) {
    for (const learner of ['m', 'f']) {
      const voice = lineVoices(story.lines, genderOf, learner, { story: true, characterVoices: characterVoices(source) });
      for (const line of story.lines) {
        const sp = line.speaker;
        if (isArText(line.text)) emit(learner, line.text, source, voice(sp), sp);
        if (line.check && line.check.kind === 'reply') {
          for (const d of line.check.distractors ?? []) if (isArText(d)) emit(learner, d, source, voice(sp), sp);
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
        const voice = {};
        for (const learner of ['m', 'f']) voice[learner] = lineVoices(node, genderOf, learner, { characterVoices: characterVoices(source) });
        for (const line of node) {
          for (const learner of ['m', 'f']) emit(learner, line.text, source, voice[learner](line.speaker), line.speaker);
          // A say line's alsoAccept (ADR 0021 §1) is never played, like an exercise's.
          for (const [k, v] of Object.entries(line)) if (k !== 'text' && k !== 'speaker' && k !== 'alsoAccept') walk(v, source);
        }
        return;
      }
      return node.forEach((x) => walk(x, source));
    }
    if (!node || typeof node !== 'object') return;
    // `audio: none` (ADR 0031 §4): an answer that ships without a clip is not an utterance to make.
    if (isArText(node)) return node.audio === 'none' ? undefined : add(node, source);
    if (typeof node.speaker === 'string' && isArText(node.text)) {
      // A lone line outside a dialogue array (none in the course today): its speaker's gender voice.
      const voice = { speakerGender: genderOf(node.speaker), dialogueJiimVoice: false };
      for (const learner of ['m', 'f']) emit(learner, node.text, source, voice, node.speaker);
      for (const [k, v] of Object.entries(node)) if (k !== 'text' && k !== 'speaker') walk(v, source);
      return;
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'alsoAccept') walk(v, source); // accepted variants are never played
  }

  const lexiconItem = (id, item) => walk(item.text, `lexicon:${id}`);
  const lesson = (l) => (l.exercises ?? []).forEach((ex, i) => walk(ex, `${l.id}#${i}:${ex.kind}`));
  // A deep-lesson chapter (ADR 0026): its beats' examples and exercises, then its check; sources `deep.u03.d1#3:insight`.
  const deepChapter = (ch) => {
    (ch.steps ?? []).forEach((st, i) => walk(st.kind === 'exercise' ? st.exercise : st, `deep.${ch.id}#${i}:${st.kind === 'exercise' ? st.exercise?.kind : st.kind}`));
    (ch.check ?? []).forEach((ex, i) => walk(ex, `deep.${ch.id}#check${i}:${ex.kind}`));
  };

  return {
    walk,
    lexiconItem,
    lesson,
    deepChapter,
    /** The whole course: lexicon, then per unit its grammar tip, checkpoint, every lesson and every deep chapter. */
    course() {
      for (const [id, item] of Object.entries(course.lexicon)) lexiconItem(id, item);
      for (const unit of course.units) {
        walk(unit.grammarTip, `${unit.id}:grammarTip`);
        walk(unit.checkpoint, `${unit.id}:checkpoint`);
        for (const l of Object.values(unit.lessonsData ?? {})) lesson(l);
        // Extension lessons (ADR 0035 §3) are off the path but played: their lines need takes like any lesson's.
        for (const l of unit.extrasData ?? []) lesson(l);
        for (const ch of unit.deepChapters ?? []) deepChapter(ch);
      }
    },
  };
}

/**
 * The rows of tools/tts-azure/manifest.json for a compiled course: one per clip key, `{ key, voice, ttsText, heTranslit,
 * sources }` sorted by key, `sources` sorted. A character-voice row (`voice` = `char:<id>`, ADR 0015 §1a) also carries
 * `speaker` (the id: tools/tts-eleven/voices.json picks its ElevenLabs voice) and `gender` (the gender voice to fall
 * back on). manifest.mjs writes them; the ElevenLabs gate test recomputes them.
 */
export function buildManifest(course) {
  const rows = new Map();
  createWalker(course, (learner, text, source, voice) => {
    const clip = lineClip(text, learner, voice);
    if (!clip.ttsText.trim()) return;
    let row = rows.get(clip.key);
    if (!row) {
      row = { key: clip.key, voice: clip.voice, ttsText: clip.ttsText, heTranslit: clip.heTranslit };
      if (voice.characterId) Object.assign(row, { speaker: voice.characterId, gender: voice.speakerGender ?? 'm' });
      row.sources = new Set();
      rows.set(clip.key, row);
    }
    row.sources.add(source);
  }).course();
  return [...rows.values()]
    .map((r) => ({ ...r, sources: [...r.sources].sort() }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
