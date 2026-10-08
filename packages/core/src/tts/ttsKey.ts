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
export type TtsVoice = typeof TTS_VOICE_MALE | typeof TTS_VOICE_FEMALE;
export type TtsGender = 'm' | 'f';

/** Structural subset of `ArText` (content-schema), so this file needs no imports from it. */
export interface TtsText {
  ar: string;
  heTranslit: string;
  byGender?: { m?: { ar: string; heTranslit: string }; f?: { ar: string; heTranslit: string } };
}

/**
 * THE voice rule.
 *  - A dialogue line is spoken by its character: female -> Sana, male -> Taim (`speakerGender`).
 *  - Everything else is Taim, except a female-addressee (`byGender.f`) variant, which is Sana (`femaleAddressee`).
 */
export function chooseVoice(ctx: { speakerGender?: TtsGender; femaleAddressee?: boolean }): TtsVoice {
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
 * `speakerGender` is set for dialogue lines spoken by a character.
 */
export function ttsClipFor(text: TtsText, learnerGender: TtsGender, speakerGender?: TtsGender): TtsClip {
  const variant = text.byGender?.[learnerGender];
  const ar = variant?.ar ?? text.ar;
  const heTranslit = variant?.heTranslit ?? text.heTranslit;
  const voice = chooseVoice({ speakerGender, femaleAddressee: learnerGender === 'f' && !!variant });
  const ttsText = ttsInputText(ar, heTranslit);
  return { key: ttsKey(voice, ttsText), voice, ttsText, heTranslit };
}
