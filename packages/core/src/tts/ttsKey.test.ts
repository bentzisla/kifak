import { describe, expect, it } from 'vitest';

import { phoneticArabicFromTranslit } from './translitToArabic';
import { TTS_VOICE_FEMALE, TTS_VOICE_MALE, TTS_VOICE_MALE_JIIM, chooseVoice, dialogueClips, dialogueJiimSpeakers, fnv1a64Hex, ttsClipFor, ttsInputText, ttsKey, type TtsText } from './ttsKey';

describe('chooseVoice', () => {
  it('uses the speaker for dialogue lines', () => {
    expect(chooseVoice({ speakerGender: 'f' })).toBe(TTS_VOICE_FEMALE);
    expect(chooseVoice({ speakerGender: 'm' })).toBe(TTS_VOICE_MALE);
    expect(chooseVoice({ speakerGender: 'm', femaleAddressee: true })).toBe(TTS_VOICE_MALE);
  });
  it('is the male voice by default and the female voice for a female-addressee variant', () => {
    expect(chooseVoice({})).toBe(TTS_VOICE_MALE);
    expect(chooseVoice({ femaleAddressee: true })).toBe(TTS_VOICE_FEMALE);
  });
});

describe('ttsKey', () => {
  it('fnv1a64 matches the reference vectors (UTF-8)', () => {
    expect(fnv1a64Hex('')).toBe('cbf29ce484222325');
    expect(fnv1a64Hex('a')).toBe('af63dc4c8601ec8c');
    expect(fnv1a64Hex('foobar')).toBe('85944171f73967e8');
  });
  it('is 16 hex chars, stable, and depends on voice and text', () => {
    const k = ttsKey(TTS_VOICE_MALE, 'مَرْحَبَا');
    expect(k).toMatch(/^[0-9a-f]{16}$/);
    expect(ttsKey(TTS_VOICE_MALE, 'مَرْحَبَا')).toBe(k);
    expect(ttsKey(TTS_VOICE_FEMALE, 'مَرْحَبَا')).not.toBe(k);
    expect(ttsKey(TTS_VOICE_MALE, 'مَرْحَبَ')).not.toBe(k);
  });
});

describe('ttsClipFor', () => {
  const how: TtsText = {
    ar: 'كيفك',
    heTranslit: 'כִּיפַכּ / כִּיפִכּ',
    byGender: { m: { ar: 'كيفَك', heTranslit: 'כִּיפַכּ' }, f: { ar: 'كيفِك', heTranslit: 'כִּיפִכּ' } },
  };
  it('mirrors resolveGender and picks the female voice for the female variant', () => {
    const m = ttsClipFor(how, 'm');
    const f = ttsClipFor(how, 'f');
    expect(m.voice).toBe(TTS_VOICE_MALE);
    expect(f.voice).toBe(TTS_VOICE_FEMALE);
    expect(m.ttsText).toBe(phoneticArabicFromTranslit('כִּיפַכּ'));
    expect(f.ttsText).toBe(phoneticArabicFromTranslit('כִּיפִכּ'));
    expect(m.key).not.toBe(f.key);
  });
  it('a gender-neutral text is Taim for every learner and has one key', () => {
    const t: TtsText = { ar: 'مرحبا', heTranslit: 'מַרְחַבַא' };
    expect(ttsClipFor(t, 'f').voice).toBe(TTS_VOICE_MALE);
    expect(ttsClipFor(t, 'f').key).toBe(ttsClipFor(t, 'm').key);
  });
  it('a dialogue speaker overrides the addressee rule', () => {
    expect(ttsClipFor(how, 'm', 'f').voice).toBe(TTS_VOICE_FEMALE);
    expect(ttsClipFor(how, 'f', 'm').voice).toBe(TTS_VOICE_MALE);
  });
  it('falls back to the Arabic text when there is no transliteration', () => {
    expect(ttsInputText('مرحبا', '')).toBe('مرحبا');
    expect(ttsClipFor({ ar: 'مرحبا', heTranslit: '' }, 'm').ttsText).toBe('مرحبا');
  });
});

describe('one voice per character inside a dialogue', () => {
  const t = (ar: string, heTranslit: string): TtsText => ({ ar, heTranslit });
  const genders: Record<string, 'm' | 'f' | undefined> = { sami: 'm', lina: 'f', user: undefined };
  const genderOf = (s: string) => genders[s];
  const plain = t('مرحبا', 'מַרְחַבָּא');
  const withJiim = t('جيت', "ג'ִית");

  it('gives every line of a male speaker with a ج line the Rami voice', () => {
    const lines = [
      { speaker: 'sami', text: plain },
      { speaker: 'lina', text: plain },
      { speaker: 'sami', text: withJiim },
    ];
    expect(dialogueJiimSpeakers(lines, genderOf, 'm')).toEqual(new Set(['sami']));
    const clips = dialogueClips(lines, genderOf, 'm');
    expect(clips[0]!.voice).toBe(TTS_VOICE_MALE_JIIM);
    expect(clips[1]!.voice).toBe(TTS_VOICE_FEMALE);
    // the ج line itself keeps the male key (the generator already speaks it with Rami)
    expect(clips[2]!.voice).toBe(TTS_VOICE_MALE);
    expect(clips[0]!.key).not.toBe(ttsClipFor(plain, 'm', 'm').key);
  });

  it('leaves a dialogue without ج, a female speaker with ج, the user and plain clips unchanged', () => {
    const noJiim = [
      { speaker: 'sami', text: plain },
      { speaker: 'user', text: plain },
    ];
    expect(dialogueJiimSpeakers(noJiim, genderOf, 'm').size).toBe(0);
    expect(dialogueClips(noJiim, genderOf, 'f').map((c) => c.key)).toEqual([ttsClipFor(plain, 'f', 'm').key, ttsClipFor(plain, 'f').key]);
    const femaleJiim = [
      { speaker: 'lina', text: withJiim },
      { speaker: 'sami', text: plain },
    ];
    expect(dialogueJiimSpeakers(femaleJiim, genderOf, 'm').size).toBe(0);
    expect(dialogueClips(femaleJiim, genderOf, 'm')[1]!.voice).toBe(TTS_VOICE_MALE);
    expect(ttsClipFor(plain, 'm').voice).toBe(TTS_VOICE_MALE);
  });
});
