import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise } from '@app/content-schema';
import { lessonOrder } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { arabicTapGloss, glossHintable, hebrewPromptArabic, hebrewTapGloss } from './context-gloss';
import { glossConcealFor, introducedIdsAt } from './word-gloss';

// The learner reports behind ADR 0020, on the real course.
const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const lessonById = (id: string) => bundle.units.flatMap((u) => u.lessonsData).find((l) => l.id === id)!;
const words = (s: string) => s.split(/\s+/).filter(Boolean);

function introducedIn(lessonId: string, exerciseIndex: number) {
  const lesson = lessonById(lessonId);
  return introducedIdsAt({ lexicon, lessonOrder: order, lessonId, exercises: lesson.exercises, exerciseIndex });
}

describe('contextual glosses on the real course (ADR 0020)', () => {
  it('u22.l3 tip: بشتغل after كنت is the past habit, with the word alone under it', () => {
    const lesson = lessonById('u22.l3');
    const at = lesson.exercises.findIndex((e) => e.kind === 'tip_card');
    const g = arabicTapGloss({ words: words('كنت بشتغل هون.'), index: 1, lexicon, introducedIds: introducedIn('u22.l3', at), lessonOrder: order });
    expect(g?.phrase).toMatchObject({ ar: 'كنت بشتغل', itemId: 'c.kunt_bashtghil' });
    expect(g?.phrase?.he).toMatch(/הייתי עובד/);
    expect(g?.hint).toBe(false);
  });

  it('u22.l3 speak_respond: the authored span glosses كنتي بتشتغلي for a female learner', () => {
    const lesson = lessonById('u22.l3');
    const at = lesson.exercises.findIndex((e) => e.kind === 'speak_respond');
    const ex = lesson.exercises[at] as Extract<Exercise, { kind: 'speak_respond' }>;
    const f = ex.questionAudio.byGender!.f!.ar;
    const g = arabicTapGloss({ words: words(f), index: 1, spans: ex.questionAudio.glosses, lexicon, introducedIds: introducedIn('u22.l3', at), gender: 'f' });
    expect(g?.phrase).toMatchObject({ ar: 'كنتي بتشتغلي', he: 'היית עובדת (כרגיל)' });
  });

  it('u19.l3 warm-up: "שולח" opens ببعت as a hint in translate_select', () => {
    const ex = {
      kind: 'translate_select',
      promptHe: lexicon['c.bib3at']!.he[0]!,
      options: [lexicon['c.bib3at']!.text, lexicon['w.risale']?.text ?? { ar: 'رسالة', heTranslit: 'רִסַאלֶה' }],
      answer: 0,
    } as Exercise;
    const introducedIds = introducedIn('u19.l3', 0);
    const args = {
      words: ['אני', 'שולח'],
      index: 1,
      lexicon,
      introducedIds,
      conceal: glossConcealFor(ex, 'm'),
      answerArabic: hebrewPromptArabic(ex, 'm'),
      hintable: glossHintable(ex.kind, false),
    };
    expect(hebrewTapGloss(args)).toMatchObject({ hint: true, words: [{ ar: 'ببعت' }] });
  });

  it('"הולך" never opens ماشي الحال when the sentence is about going', () => {
    const ex = { kind: 'tile_build', promptHe: 'אני הולך', answer: { ar: 'أنا رايح', heTranslit: 'אַנַא רַאיֵח' }, distractors: [] } as unknown as Exercise;
    const g = hebrewTapGloss({ words: ['אני', 'הולך'], index: 1, lexicon, introducedIds: introducedIn('u13.l3', 0), answerArabic: hebrewPromptArabic(ex, 'm') });
    expect(g?.words.map((w) => w.ar)).not.toContain('ماشي الحال');
  });
});
