import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson } from '@app/content-schema';
import { createSession, current } from './session';
import { sayAskerOf, voicedByAsker } from './say-he-to-ar';
import { textVoice, lineClip, ttsClipFor } from '../tts/ttsKey';

type Say = Extract<Exercise, { kind: 'say_he_to_ar' }>;

// u29.l3: Samira pictured beside "סליחה, אני מצטער" for a male learner (Ben's report; his decision 2026-11-22).
const sorry: Say = {
  kind: 'say_he_to_ar',
  promptHe: 'סליחה, אני {מצטער|מצטערת}, לא התכוונתי',
  target: {
    ar: 'آسف، مش قصدي. / آسفة، مش قصدي.',
    heTranslit: 'אַסֵף, מִש אַצְדִי. / אַסְפֶה, מִש אַצְדִי.',
    byGender: { m: { ar: 'آسف، مش قصدي.', heTranslit: 'אַסֵף, מִש אַצְדִי.' }, f: { ar: 'آسفة، مش قصدي.', heTranslit: 'אַסְפֶה, מִש אַצְדִי.' } },
  },
};

describe('say_he_to_ar in the asker\'s gender', () => {
  it('Samira asks, unless the sentence names her', () => {
    expect(sayAskerOf('סליחה')).toEqual({ character: 'samira', gender: 'f' });
    expect(sayAskerOf('מה שלומך, סמירה?')).toEqual({ character: 'abu_samir', gender: 'm' });
  });

  it('resolves the prompt and the Arabic for the asker', () => {
    const e = voicedByAsker(sorry);
    expect(e.promptHe).toBe('סליחה, אני מצטערת, לא התכוונתי');
    expect(e.target).toEqual({ ar: 'آسفة، مش قصدي.', heTranslit: 'אַסְפֶה, מִש אַצְדִי.', speaker: 'f' });
  });

  it('plays the clip a female learner hears, whatever the learner\'s gender (the 1.10.56 e2e regression)', () => {
    const recorded = ttsClipFor(sorry.target, 'f').key;
    const target = voicedByAsker(sorry).target;
    for (const learner of ['m', 'f'] as const) expect(lineClip(target, learner, textVoice(target, () => undefined)).key).toBe(recorded);
  });

  it('a text with no gender forms keeps its clip key', () => {
    const plain: Say = { kind: 'say_he_to_ar', promptHe: 'אני {לומד|לומדת} ערבית', target: { ar: 'بتعلّم عربي', heTranslit: 'בַּתְעַלַּם עַרַבִּי' } };
    expect(voicedByAsker(plain).target).toBe(plain.target);
  });

  it('an imperative to the learner keeps its {m|f}; a prompt about the learner is left alone', () => {
    const ask: Say = { kind: 'say_he_to_ar', promptHe: '{שאל|שאלי} את כרים: מה שלומך?', target: { ar: 'كيفك؟', heTranslit: 'כִּיפַכּ?' } };
    expect(voicedByAsker(ask).promptHe).toBe('{שאל|שאלי} את כרים: מה שלומך?');
    const self: Say = { ...sorry, promptHe: '{אמור|אמרי} על עצמך: אני {מצטער|מצטערת}' };
    expect(voicedByAsker(self)).toBe(self);
  });

  it('a prompt already in one gender (a review asks the resolved lexicon) keeps the learner\'s Arabic (Ben\'s reports 2026-12)', () => {
    const help: Say = {
      kind: 'say_he_to_ar',
      promptHe: 'תוכל לעזור לי?',
      target: {
        ar: 'ممكن تساعدني؟ / ممكن تساعديني؟',
        heTranslit: 'מֻמְכִּן תְסַאעִדְנִי? / מֻמְכִּן תְסַאעְדִינִי?',
        byGender: { m: { ar: 'ممكن تساعدني؟', heTranslit: 'מֻמְכִּן תְסַאעִדְנִי?' }, f: { ar: 'ممكن تساعديني؟', heTranslit: 'מֻמְכִּן תְסַאעְדִינִי?' } },
      },
    };
    expect(voicedByAsker(help)).toBe(help);
    const lesson = { id: 'review.2026-12-07', exercises: [help] } as unknown as Lesson;
    const said = current(createSession(lesson, { skipSpeaking: false } as never))!.exercise as Say;
    expect(said.target.byGender?.m?.ar).toBe('ممكن تساعدني؟');
  });

  it('a session plays it so for a male learner too; typed (speaking off) it keeps the learner\'s gender', () => {
    const lesson = { id: 'u29.l3', exercises: [sorry] } as unknown as Lesson;
    const said = current(createSession(lesson, { skipSpeaking: false } as never))!.exercise as Say;
    expect(said.target.ar).toBe('آسفة، مش قصدي.');
    const typed = current(createSession(lesson, { skipSpeaking: true } as never))!.exercise;
    expect(typed.kind).toBe('type_ar');
  });
});
