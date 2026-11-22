/**
 * Pre-generated Azure neural-TTS audio: which voice speaks an utterance, and the stable key of its mp3.
 *
 * Shared by the app (apps/mobile useArabicAudio: look up `ttsAssets[key]`) and by tools/tts-azure/manifest.mjs
 * (which lists every key to generate), so both MUST compute identical keys. Pure TS, no dependencies, and it
 * runs under plain `node --experimental-strip-types` (hence the explicit `.ts` import and no enums/namespaces).
 */
import { phoneticArabicFromTranslit } from './translitToArabic.ts';

export const TTS_VOICE_MALE = 'ar-JO-TaimNeural';
// The Lebanese voice: to a native ear it is the closest Azure voice to Palestinian speech (ar-JO-SanaNeural sounded like MSA).
export const TTS_VOICE_FEMALE = 'ar-LB-LaylaNeural';
/** The Jordanian male voice cannot say ج as j, so a male clip containing ج is synthesized by this voice (tools/tts-azure/generate.mjs). */
export const TTS_VOICE_MALE_JIIM = 'ar-LB-RamiNeural';
/**
 * Character voices (ADR 0015 §1a): in a unit with `characterVoices`, a line spoken by a character (or a story's narrator)
 * is keyed by `char:<characterId>` instead of a gender voice, so two characters of the same gender get two clips.
 * The ElevenLabs voice of each id is in tools/tts-eleven/voices.json. Azure never makes these clips (u27+, §5a).
 */
export const TTS_CHARACTER_VOICE_PREFIX = 'char:';
export type TtsCharacterVoice = `char:${string}`;
export type TtsVoice = typeof TTS_VOICE_MALE | typeof TTS_VOICE_FEMALE | typeof TTS_VOICE_MALE_JIIM | TtsCharacterVoice;
export type TtsGender = 'm' | 'f';

/** Structural subset of `ArText` (content-schema), so this file needs no imports from it. */
export interface TtsText {
  ar: string;
  heTranslit: string;
  byGender?: { m?: { ar: string; heTranslit: string }; f?: { ar: string; heTranslit: string } };
  /** Who says a text outside a dialogue or story (`ArText.speaker`): a character id, or `m` / `f` for an unnamed man or woman (`textVoice`). */
  speaker?: string;
}

/**
 * THE voice rule.
 *  - A dialogue line is spoken by its character: female -> Layla, male -> Taim (`speakerGender`).
 *  - A male character with a ج line anywhere in the same dialogue speaks ALL his lines with Rami (`dialogueJiimVoice`),
 *    because Taim cannot say ج: otherwise the learner hears two voices for one character.
 *  - Everything else is Taim, except a female-addressee (`byGender.f`) variant, which is Layla (`femaleAddressee`).
 *  - In a `characterVoices` unit (ADR 0015 §1a) a character's or a story narrator's line is `char:<id>` (`characterId`,
 *    set only by `lineVoices`), whatever the rules above say.
 */
export function chooseVoice(ctx: {
  speakerGender?: TtsGender;
  femaleAddressee?: boolean;
  dialogueJiimVoice?: boolean;
  characterId?: string;
}): TtsVoice {
  if (ctx.characterId) return `${TTS_CHARACTER_VOICE_PREFIX}${ctx.characterId}`;
  if (ctx.speakerGender === 'm' && ctx.dialogueJiimVoice) return TTS_VOICE_MALE_JIIM;
  if (ctx.speakerGender) return ctx.speakerGender === 'f' ? TTS_VOICE_FEMALE : TTS_VOICE_MALE;
  return ctx.femaleAddressee ? TTS_VOICE_FEMALE : TTS_VOICE_MALE;
}

/** The text sent to Azure: the dialect respelling of the transliteration, or the Arabic text when that is empty. */
export function ttsInputText(ar: string, heTranslit: string): string {
  return (heTranslit ? phoneticArabicFromTranslit(heTranslit) : '') || ar;
}

function utf8Bytes(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** FNV-1a 64-bit over the UTF-8 bytes, as 16 lowercase hex chars. */
export function fnv1a64Hex(s: string): string {
  const MASK = (1n << 64n) - 1n;
  const PRIME = 0x100000001b3n;
  let h = 0xcbf29ce484222325n;
  for (const b of utf8Bytes(s)) h = ((h ^ BigInt(b)) * PRIME) & MASK;
  return h.toString(16).padStart(16, '0');
}

/** Stable file key of one clip: hash of `voice|ttsText`. The mp3 lives at `assets/audio/tts/<key>.mp3`. */
export function ttsKey(voice: string, ttsText: string): string {
  return fnv1a64Hex(`${voice}|${ttsText}`);
}

export interface TtsClip {
  key: string;
  voice: TtsVoice;
  ttsText: string;
  heTranslit: string;
}

/**
 * The clip the app plays for `text` as shown to a learner of `learnerGender`, mirroring `resolveGender`:
 * a `byGender` variant is used when present for that gender, otherwise the base text.
 * `speakerGender` is set for dialogue lines spoken by a character; `characterId` only in a `characterVoices` unit
 * (ADR 0015 §1a, given by `lineVoices`), and the voice is then that character's.
 */
export function ttsClipFor(
  text: TtsText,
  learnerGender: TtsGender,
  speakerGender?: TtsGender,
  dialogueJiimVoice = false,
  characterId?: string,
): TtsClip {
  const variant = text.byGender?.[learnerGender];
  const ar = variant?.ar ?? text.ar;
  const heTranslit = variant?.heTranslit ?? text.heTranslit;
  const ttsText = ttsInputText(ar, heTranslit);
  // A line that itself contains ج keeps the male key: the generator already speaks it with Rami (no duplicate clip).
  const voice = chooseVoice({
    speakerGender,
    femaleAddressee: learnerGender === 'f' && !!variant,
    dialogueJiimVoice: dialogueJiimVoice && !ttsText.includes('ج'),
    characterId,
  });
  return { key: ttsKey(voice, ttsText), voice, ttsText, heTranslit };
}

/** Structural subset of a dialogue line. */
export interface TtsDialogueLine {
  speaker: string;
  text: TtsText;
}

/** How a dialogue or story is voiced: `characterVoices` is its unit's flag (ADR 0015 §1a), `story` marks a `story` (ADR 0014 §4). */
export interface TtsLinesOptions {
  characterVoices?: boolean;
  story?: boolean;
}

/** The voice of one speaker's lines: the arguments of `ttsClipFor` after the learner gender (and the app's play options). */
export interface TtsLineVoice {
  speakerGender?: TtsGender;
  dialogueJiimVoice: boolean;
  /** Only in a `characterVoices` unit: a character's id, or `narrator` in a story. */
  characterId?: string;
}

/**
 * The speakers of one dialogue that must be voiced by Rami for a learner of `learnerGender`: male characters
 * (`genderOf(speaker) === 'm'`) with at least one line whose spoken text contains ج. All their lines then use Rami.
 */
export function dialogueJiimSpeakers(
  lines: readonly TtsDialogueLine[],
  genderOf: (speaker: string) => TtsGender | undefined,
  learnerGender: TtsGender,
): Set<string> {
  const out = new Set<string>();
  for (const l of lines) {
    if (genderOf(l.speaker) !== 'm' || out.has(l.speaker)) continue;
    if (ttsClipFor(l.text, learnerGender, 'm').ttsText.includes('ج')) out.add(l.speaker);
  }
  return out;
}

/**
 * Voice gender of a speaker in a story (ADR 0014 §4): a character keeps its own; the `narrator` takes the gender no
 * character of the story has, and the male voice when both (or neither) are taken. `genderOf` knows characters only.
 */
export function storyVoiceGender(
  lines: readonly { speaker: string }[],
  speaker: string,
  genderOf: (speaker: string) => TtsGender | undefined,
): TtsGender | undefined {
  if (speaker !== 'narrator') return genderOf(speaker);
  const taken = new Set<TtsGender>();
  for (const l of lines) {
    const g = l.speaker === 'narrator' ? undefined : genderOf(l.speaker);
    if (g) taken.add(g);
  }
  return taken.has('m') && !taken.has('f') ? 'f' : 'm';
}

/**
 * THE voice of each speaker of one dialogue or story, shared by the app (Dialogue, Story) and tools/tts-azure/walk.mjs.
 *  - Default: the speaker's gender voice with the ج rule (`dialogueJiimSpeakers`); in a story the narrator's gender is
 *    `storyVoiceGender`.
 *  - `characterVoices` (ADR 0015 §1a): a character (a speaker `genderOf` knows) gets `characterId` = its id, so its key is
 *    `char:<id>|ttsText`; a story's `narrator` is `char:narrator`, one female voice for every story (Ben, 2026-10-23).
 *    The learner's own `user` lines and unknown speakers keep the default rule.
 * `genderOf` knows characters only (never `user` or `narrator`).
 */
export function lineVoices(
  lines: readonly TtsDialogueLine[],
  genderOf: (speaker: string) => TtsGender | undefined,
  learnerGender: TtsGender,
  opts: TtsLinesOptions = {},
): (speaker: string) => TtsLineVoice {
  const cv = !!opts.characterVoices;
  const voiceOf = (sp: string): TtsGender | undefined =>
    !opts.story ? genderOf(sp) : cv && sp === 'narrator' ? 'f' : storyVoiceGender(lines, sp, genderOf);
  const jiim = dialogueJiimSpeakers(lines, voiceOf, learnerGender);
  return (speaker) => {
    const own = cv && (genderOf(speaker) !== undefined || (!!opts.story && speaker === 'narrator'));
    return { speakerGender: voiceOf(speaker), dialogueJiimVoice: jiim.has(speaker), ...(own ? { characterId: speaker } : {}) };
  };
}

/**
 * The voice of a text outside a dialogue or story (ADR 0015 §1b): a question a character asks in `speak_respond`, a sentence a
 * woman says in `listen_select`, an example of a tip. Its `speaker` names who says it:
 *  - `m` / `f`: an unnamed man or woman, the gender voice;
 *  - a character `genderOf` knows: that character's gender voice, or in a `characterVoices` unit its own voice (`char:<id>`);
 *  - none (or unknown): no speaker, the learner-gender rule of `ttsClipFor` (Layla only for a female-addressee variant).
 * Shared by the app (`useArabicAudio`) and tools/tts-azure/walk.mjs, so both compute the same key.
 */
export function textVoice(
  text: TtsText,
  genderOf: (speaker: string) => TtsGender | undefined,
  opts: { characterVoices?: boolean } = {},
): TtsLineVoice {
  const sp = text.speaker;
  if (sp === 'm' || sp === 'f') return { speakerGender: sp, dialogueJiimVoice: false };
  const g = sp ? genderOf(sp) : undefined;
  if (!sp || !g) return { dialogueJiimVoice: false };
  return { speakerGender: g, dialogueJiimVoice: false, ...(opts.characterVoices ? { characterId: sp } : {}) };
}

/**
 * The voices to try for a text outside a dialogue or story, best first: `textVoice` in the voice mode of the lesson on
 * screen, then (only when the speaker is a character, whose clip differs between the two modes) the other mode. A warm-up
 * or review plays exercises of other units: a u21 sentence a character says, played in a u30 warm-up (`characterVoices`),
 * has only its gender-voice clip, and a u28 one played in a review (no unit, no `characterVoices`) has only its `char:<id>`
 * clip, so the first voice alone found nothing and the line was silent.
 */
export function textVoices(
  text: TtsText,
  genderOf: (speaker: string) => TtsGender | undefined,
  opts: { characterVoices?: boolean } = {},
): TtsLineVoice[] {
  const first = textVoice(text, genderOf, opts);
  const other = textVoice(text, genderOf, { characterVoices: !opts.characterVoices });
  return first.characterId === other.characterId ? [first] : [first, other];
}

/** `ttsClipFor` of `text` in a voice `lineVoices` gave. */
export function lineClip(text: TtsText, learnerGender: TtsGender, voice: TtsLineVoice): TtsClip {
  return ttsClipFor(text, learnerGender, voice.speakerGender, voice.dialogueJiimVoice, voice.characterId);
}

/** Clip of every line of a dialogue (same order), applying the one-voice-per-character rule. */
export function dialogueClips(
  lines: readonly TtsDialogueLine[],
  genderOf: (speaker: string) => TtsGender | undefined,
  learnerGender: TtsGender,
  opts: Omit<TtsLinesOptions, 'story'> = {},
): TtsClip[] {
  const voice = lineVoices(lines, genderOf, learnerGender, opts);
  return lines.map((l) => lineClip(l.text, learnerGender, voice(l.speaker)));
}

/** Clip of every line of a story (same order): `dialogueClips` with the narrator voiced by `lineVoices`' story rule. */
export function storyClips(
  lines: readonly TtsDialogueLine[],
  genderOf: (speaker: string) => TtsGender | undefined,
  learnerGender: TtsGender,
  opts: Omit<TtsLinesOptions, 'story'> = {},
): TtsClip[] {
  const voice = lineVoices(lines, genderOf, learnerGender, { ...opts, story: true });
  return lines.map((l) => lineClip(l.text, learnerGender, voice(l.speaker)));
}

/** Clip of any `text` spoken in `speaker`'s voice inside the story `lines` (a `reply` option is spoken by its line's speaker). */
export function storyTextClip(
  lines: readonly TtsDialogueLine[],
  speaker: string,
  text: TtsText,
  genderOf: (speaker: string) => TtsGender | undefined,
  learnerGender: TtsGender,
  opts: Omit<TtsLinesOptions, 'story'> = {},
): TtsClip {
  return lineClip(text, learnerGender, lineVoices(lines, genderOf, learnerGender, { ...opts, story: true })(speaker));
}
