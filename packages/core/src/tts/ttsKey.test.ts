import { describe, expect, it } from 'vitest';

import { phoneticArabicFromTranslit } from './translitToArabic';
import { TTS_VOICE_FEMALE, TTS_VOICE_MALE, TTS_VOICE_MALE_JIIM, chooseVoice, dialogueClips, dialogueJiimSpeakers, fnv1a64Hex, lineVoices, storyClips, storyTextClip, storyVoiceGender, textVoice,
  textVoices, lineClip, ttsClipFor, ttsInputText, ttsKey, type TtsText } from './ttsKey';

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

describe('story voices (ADR 0014 §4)', () => {
  const genders: Record<string, 'm' | 'f'> = { sami: 'm', lina: 'f', rami: 'm', dana: 'f' };
  const genderOf = (sp: string) => genders[sp];
  const t = (ar: string): TtsText => ({ ar, heTranslit: 'א' });
  it('a character keeps its own voice', () => {
    expect(storyVoiceGender([{ speaker: 'sami' }, { speaker: 'lina' }], 'sami', genderOf)).toBe('m');
    expect(storyVoiceGender([{ speaker: 'sami' }, { speaker: 'lina' }], 'lina', genderOf)).toBe('f');
  });
  it('the narrator takes the gender that no character has, and the male voice when both are taken', () => {
    const narrator = (...speakers: string[]) => storyVoiceGender([{ speaker: 'narrator' }, ...speakers.map((speaker) => ({ speaker }))], 'narrator', genderOf);
    expect(narrator('sami', 'rami')).toBe('f');
    expect(narrator('lina', 'dana')).toBe('m');
    expect(narrator('sami', 'lina')).toBe('m');
  });
  it('storyClips voices the narrator that way', () => {
    const lines = [
      { speaker: 'narrator', text: t('شكرا') },
      { speaker: 'sami', text: t('شكرا') },
      { speaker: 'rami', text: t('شكرا') },
    ];
    expect(storyClips(lines, genderOf, 'm').map((c) => c.voice)).toEqual([TTS_VOICE_FEMALE, TTS_VOICE_MALE, TTS_VOICE_MALE]);
  });
  it('a reply option is spoken in the voice of its speaker', () => {
    const lines = [{ speaker: 'lina', text: t('شكرا') }, { speaker: 'sami', text: t('شكرا') }];
    expect(storyTextClip(lines, 'lina', t('كيفك'), genderOf, 'm').voice).toBe(TTS_VOICE_FEMALE);
    expect(storyTextClip(lines, 'sami', t('كيفك'), genderOf, 'm').voice).toBe(TTS_VOICE_MALE);
    expect(storyTextClip(lines, 'sami', t('كيفك'), genderOf, 'f').key).toBe(ttsClipFor(t('كيفك'), 'f', 'm').key);
  });
});

describe('character voices (ADR 0015 §1a)', () => {
  const genders: Record<string, 'm' | 'f'> = { samira: 'f', judy: 'f', karim: 'm', abu_samir: 'm' };
  const genderOf = (sp: string) => genders[sp];
  const t = (ar: string, heTranslit = 'שֻׁכְּרַן'): TtsText => ({ ar, heTranslit });
  const same = t('شكرا');
  const women = [
    { speaker: 'samira', text: same },
    { speaker: 'judy', text: same },
    { speaker: 'user', text: same },
  ];
  const men = [
    { speaker: 'karim', text: t('جيت', "ג'ִית") },
    { speaker: 'abu_samir', text: same },
  ];

  it('two characters of the same gender saying the same text get two clips', () => {
    for (const g of ['m', 'f'] as const) {
      const [a, b] = dialogueClips(women, genderOf, g, { characterVoices: true });
      expect(a!.voice).toBe('char:samira');
      expect(b!.voice).toBe('char:judy');
      expect(a!.key).not.toBe(b!.key);
      expect(a!.key).toBe(ttsKey('char:samira', a!.ttsText));
      const [k, s] = dialogueClips(men, genderOf, g, { characterVoices: true });
      expect([k!.voice, s!.voice]).toEqual(['char:karim', 'char:abu_samir']);
    }
  });

  it('the learner keeps the gender rule, and without the flag nothing changes', () => {
    expect(dialogueClips(women, genderOf, 'f', { characterVoices: true })[2]!.key).toBe(ttsClipFor(same, 'f').key);
    expect(dialogueClips(women, genderOf, 'm')).toEqual(dialogueClips(women, genderOf, 'm', { characterVoices: false }));
    expect(dialogueClips(women, genderOf, 'm').map((c) => c.voice)).toEqual([TTS_VOICE_FEMALE, TTS_VOICE_FEMALE, TTS_VOICE_MALE]);
    // without the flag the ج rule still applies (karim's ج line keeps the male key, his other lines would be Rami)
    expect(dialogueClips(men, genderOf, 'm').map((c) => c.voice)).toEqual([TTS_VOICE_MALE, TTS_VOICE_MALE]);
    expect(lineVoices(men, genderOf, 'm')('karim')).toEqual({ speakerGender: 'm', dialogueJiimVoice: true });
  });

  it('a story narrator is char:narrator with a female fallback gender; reply options follow their speaker', () => {
    const story = [
      { speaker: 'narrator', text: same },
      { speaker: 'karim', text: same },
      { speaker: 'abu_samir', text: same },
    ];
    expect(storyClips(story, genderOf, 'm', { characterVoices: true }).map((c) => c.voice)).toEqual(['char:narrator', 'char:karim', 'char:abu_samir']);
    expect(lineVoices(story, genderOf, 'm', { story: true, characterVoices: true })('narrator')).toEqual({
      speakerGender: 'f',
      dialogueJiimVoice: false,
      characterId: 'narrator',
    });
    expect(storyTextClip(story, 'abu_samir', t('لأ'), genderOf, 'f', { characterVoices: true }).voice).toBe('char:abu_samir');
    // without the flag the narrator still takes the gender no character has (ADR 0014 §4)
    expect(storyClips(story, genderOf, 'm').map((c) => c.voice)).toEqual([TTS_VOICE_FEMALE, TTS_VOICE_MALE, TTS_VOICE_MALE]);
    // `narrator` is a voice of its own only in a story
    expect(dialogueClips([{ speaker: 'narrator', text: same }], genderOf, 'm', { characterVoices: true })[0]!.voice).toBe(TTS_VOICE_MALE);
  });

  it('a byGender line of a character varies by learner gender, in the character voice', () => {
    const toYou: TtsText = { ar: 'كيفك', heTranslit: 'כִּיפַכּ', byGender: { f: { ar: 'كيفك', heTranslit: 'כִּיפִכּ' } } };
    const [m] = dialogueClips([{ speaker: 'samira', text: toYou }], genderOf, 'm', { characterVoices: true });
    const [f] = dialogueClips([{ speaker: 'samira', text: toYou }], genderOf, 'f', { characterVoices: true });
    expect([m!.voice, f!.voice]).toEqual(['char:samira', 'char:samira']);
    expect(m!.key).not.toBe(f!.key);
  });
});

describe('textVoice (ADR 0015 §1b): who says a text outside a dialogue', () => {
  const genderOf = (s: string) => ({ samira: 'f', karim: 'm', judy: 'f' })[s] as 'm' | 'f' | undefined;
  const hello: TtsText = { ar: 'السلام عليكم', heTranslit: 'אִסַּלַאמוּ עַלֵיכֻּם' };
  const where: TtsText = { ar: 'وين ساكن؟', heTranslit: 'וֵין סַאכֶּן?', byGender: { m: { ar: 'وين ساكن؟', heTranslit: 'וֵין סַאכֶּן?' }, f: { ar: 'وين ساكنة؟', heTranslit: 'וֵין סַאכְּנֶה?' } } };
  const clip = (t: TtsText, g: 'm' | 'f', cv = false) => lineClip(t, g, textVoice(t, genderOf, { characterVoices: cv }));

  it('no speaker keeps the learner-gender rule (the key every text had before)', () => {
    for (const g of ['m', 'f'] as const) {
      expect(clip(hello, g).key).toBe(ttsClipFor(hello, g).key);
      expect(clip(where, g).key).toBe(ttsClipFor(where, g).key);
    }
  });
  it('a female character is the female voice for both learners, a male one the male voice', () => {
    for (const g of ['m', 'f'] as const) {
      expect(clip({ ...hello, speaker: 'samira' }, g).voice).toBe(TTS_VOICE_FEMALE);
      expect(clip({ ...where, speaker: 'samira' }, g).voice).toBe(TTS_VOICE_FEMALE);
      expect(clip({ ...where, speaker: 'karim' }, g).voice).toBe(TTS_VOICE_MALE);
    }
    // the addressee form still follows the learner
    expect(clip({ ...where, speaker: 'samira' }, 'f').ttsText).not.toBe(clip({ ...where, speaker: 'samira' }, 'm').ttsText);
  });
  it('m / f is an unnamed man or woman; an unknown id is no speaker', () => {
    expect(clip({ ...hello, speaker: 'f' }, 'm').voice).toBe(TTS_VOICE_FEMALE);
    expect(clip({ ...where, speaker: 'm' }, 'f').voice).toBe(TTS_VOICE_MALE);
    expect(clip({ ...hello, speaker: 'nobody' }, 'm').key).toBe(ttsClipFor(hello, 'm').key);
  });
  it('in a characterVoices unit a character speaks with its own voice; m / f keep the gender voice', () => {
    expect(clip({ ...hello, speaker: 'judy' }, 'm', true).voice).toBe('char:judy');
    expect(clip({ ...hello, speaker: 'f' }, 'm', true).voice).toBe(TTS_VOICE_FEMALE);
  });
});

describe('textVoices: a line played outside its own unit (warm-up, review) still finds its clip', () => {
  const genderOf = (s: string) => ({ judy: 'f', karim: 'm' })[s] as 'm' | 'f' | undefined;
  const hello: TtsText = { ar: 'السلام عليكم', heTranslit: 'אִסַּלַאמוּ עַלֵיכֻּם' };
  const keys = (t: TtsText, cv: boolean) => textVoices(t, genderOf, { characterVoices: cv }).map((v) => lineClip(t, 'm', v).voice);

  it('a character: the voice of the lesson on screen first, then the other mode', () => {
    expect(keys({ ...hello, speaker: 'judy' }, true)).toEqual(['char:judy', TTS_VOICE_FEMALE]);
    expect(keys({ ...hello, speaker: 'karim' }, false)).toEqual([TTS_VOICE_MALE, 'char:karim']);
  });
  it('no speaker, m / f or an unknown id: one voice, the same in both modes', () => {
    expect(keys(hello, true)).toEqual([TTS_VOICE_MALE]);
    expect(keys({ ...hello, speaker: 'f' }, true)).toEqual([TTS_VOICE_FEMALE]);
    expect(keys({ ...hello, speaker: 'nobody' }, false)).toEqual([TTS_VOICE_MALE]);
  });
});
