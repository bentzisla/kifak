import { describe, expect, it } from 'vitest';
import type { ArText, CourseBundle, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { accuracyBandLineHe, learnedWords, reviewedWords, sayableSentence, worthAnotherLook } from './lessonRecap';
import { accuracyBandOf } from './report';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const lessons = bundle.units.flatMap((u) => u.lessonsData);

const ar = (text: string, heTranslit = text): ArText => ({ ar: text, heTranslit });
const lesson = (exercises: Lesson['exercises']): Lesson => ({ id: 'u99.l1', type: 'intro', newItems: [], reviewItems: [], exercises });
const item = (id: string, kind: LexiconItem['kind'], text: ArText, he: string[]): LexiconItem =>
  ({ id, kind, text, he, audio: [], introducedIn: 'u99.l1', reviewStatus: 'draft' }) as LexiconItem;

describe('sayableSentence', () => {
  it('is null for a lesson without a speaking exercise', () => {
    const l = lesson([{ kind: 'read_select', prompt: ar('مرحبا'), options: ['a', 'b'], answer: 0 }]);
    expect(sayableSentence(l, {}, 'm')).toBeNull();
    expect(sayableSentence(lesson([]), {}, 'f')).toBeNull();
  });

  it('takes the answer of a speak_respond and resolves byGender', () => {
    const expected: ArText = { ...ar('منيح'), byGender: { m: ar('منيح'), f: ar('منيحة', 'מניחה') } };
    const l = lesson([{ kind: 'speak_respond', questionAudio: ar('كيفك'), expected: [expected], promptHe: 'ענו' }]);
    const m = sayableSentence(l, {}, 'm')!;
    const f = sayableSentence(l, {}, 'f')!;
    expect(m.text.ar).toBe('منيح');
    expect(f.text.ar).toBe('منيحة');
    expect(f.text.heTranslit).toBe('מניחה');
    expect(f.text.byGender).toBeUndefined();
    expect(f.source).toBe(expected); // the player plays the authored text
  });

  it('prefers speak_respond over a later say_he_to_ar / speak among the last two, else the later one', () => {
    const respond: Exercise = { kind: 'speak_respond', questionAudio: ar('س'), expected: [ar('جواب')], promptHe: 'ענו' };
    const say: Exercise = { kind: 'say_he_to_ar', promptHe: 'שלום', target: ar('مرحبا') };
    const speak: Exercise = { kind: 'speak', target: ar('اهلا') };
    expect(sayableSentence(lesson([respond, say]), {}, 'm')!.kind).toBe('speak_respond');
    expect(sayableSentence(lesson([say, speak]), {}, 'm')!.kind).toBe('say_he_to_ar');
    expect(sayableSentence(lesson([speak, respond, say, { kind: 'read_select', prompt: ar('x'), options: ['a'], answer: 0 }]), {}, 'm')!.exerciseIndex).toBe(1);
    // a speaking exercise earlier than the last two is not "last-ish"
    expect(sayableSentence(lesson([respond, say, speak]), {}, 'm')!.kind).toBe('say_he_to_ar');
  });

  it('takes the Hebrew meaning from the lexicon, else from say_he_to_ar, resolving gendered copy', () => {
    const lex = { 'c.x': item('c.x', 'chunk', ar('مرحبا'), ['שלום {לך|לך}']) };
    const speak = lesson([{ kind: 'speak', target: ar('مرحبا') }]);
    expect(sayableSentence(speak, lex, 'm')!.he).toBe('שלום לך');
    const say = lesson([{ kind: 'say_he_to_ar', promptHe: 'את {מוכן|מוכנה}', target: ar('جاهز') }]);
    expect(sayableSentence(say, {}, 'f')!.he).toBe('את מוכנה');
    expect(sayableSentence(speak, {}, 'm')!.he).toBeUndefined();
  });

  it('falls back to the speak prompt as the meaning and to the situation of a speak_respond', () => {
    const speak = lesson([{ kind: 'speak', target: ar('نعيم'), promptHe: 'אמרו: נעים מאוד' }]);
    expect(sayableSentence(speak, {}, 'm')!.he).toBe('נעים מאוד');
    const asked = lesson([{ kind: 'speak', target: ar('وين'), promptHe: 'שאלו את כרים: מאיפה אתה?' }]);
    expect(sayableSentence(asked, {}, 'm')!.he).toBe('מאיפה אתה?');
    const respond = lesson([{ kind: 'speak_respond', questionAudio: ar('س'), expected: [ar('جواب')], promptHe: 'סמירה אומרת לך "תודה". ענו.' }]);
    const s = sayableSentence(respond, {}, 'm')!;
    expect(s.he).toBeUndefined();
    expect(s.situationHe).toBe('סמירה אומרת לך "תודה".');
  });

  it('reads the singular, gendered prompts too (raw {m|f} or already resolved)', () => {
    const raw = lesson([{ kind: 'speak', target: ar('نعيم'), promptHe: '{אמור|אמרי}: נעים מאוד' }]);
    expect(sayableSentence(raw, {}, 'f')!.he).toBe('נעים מאוד');
    const asked = lesson([{ kind: 'speak', target: ar('وين'), promptHe: 'שאלי את כרים: מאיפה אתה?' }]);
    expect(sayableSentence(asked, {}, 'f')!.he).toBe('מאיפה אתה?');
    const respond = lesson([{ kind: 'speak_respond', questionAudio: ar('س'), expected: [ar('جواب')], promptHe: 'סמירה אומרת לך "תודה". {ענה|עני}.' }]);
    expect(sayableSentence(respond, {}, 'm')!.situationHe).toBe('סמירה אומרת לך "תודה".');
  });

  it('never throws on a malformed lesson', () => {
    expect(sayableSentence({} as Lesson, {}, 'm')).toBeNull();
    expect(sayableSentence(lesson([{ kind: 'speak_respond', expected: [] } as never]), {}, 'm')).toBeNull();
  });

  it('answers every lesson of the course, with Arabic for both genders when it finds a sentence', () => {
    let found = 0;
    for (const l of lessons) {
      for (const g of ['m', 'f'] as const) {
        const s = sayableSentence(l, lexicon, g);
        if (s === null) {
          expect(l.exercises.some((e) => e.kind === 'speak_respond' || e.kind === 'say_he_to_ar' || e.kind === 'speak'), l.id).toBe(false);
          continue;
        }
        if (g === 'm') found++;
        expect(s.text.ar.length, l.id).toBeGreaterThan(0);
        expect(s.text.heTranslit.length, l.id).toBeGreaterThan(0);
        expect(['speak_respond', 'say_he_to_ar', 'speak']).toContain(l.exercises[s.exerciseIndex]!.kind);
      }
    }
    expect(found).toBeGreaterThan(lessons.length / 2);
  });
});

describe('worthAnotherLook', () => {
  const lex: Record<string, LexiconItem> = {
    'w.a': item('w.a', 'word', ar('أ'), ['א']),
    'w.b': item('w.b', 'word', ar('ب'), ['ב']),
    'g.c': item('g.c', 'grammar', ar('ج · ج'), ['ג']),
    'w.d': item('w.d', 'word', ar('د'), ['ד']),
    'w.e': item('w.e', 'word', ar('ه'), ['ה']),
    'w.f': item('w.f', 'word', ar('و'), ['ו']),
    'w.g': item('w.g', 'word', ar('ز'), ['ז']),
  };
  it('lists the items graded again, once each, first met first', () => {
    const grades = [
      { itemId: 'w.b', grade: 'again' as const },
      { itemId: 'w.a', grade: 'good' as const },
      { itemId: 'w.b', grade: 'again' as const },
      { itemId: 'w.d', grade: 'hard' as const },
      { itemId: 'w.e', grade: 'again' as const },
    ];
    expect(worthAnotherLook(grades, lex).map((i) => i.id)).toEqual(['w.b', 'w.e']);
  });
  it('is empty without mistakes, skips unknown and grammar items, and stops at five', () => {
    expect(worthAnotherLook([{ itemId: 'w.a', grade: 'easy' }], lex)).toEqual([]);
    expect(worthAnotherLook([], lex)).toEqual([]);
    expect(worthAnotherLook([{ itemId: 'w.zzz', grade: 'again' }, { itemId: 'g.c', grade: 'again' }], lex)).toEqual([]);
    const all = Object.keys(lex).map((itemId) => ({ itemId, grade: 'again' as const }));
    expect(worthAnotherLook(all, lex)).toHaveLength(5);
    expect(worthAnotherLook(all, lex, 2)).toHaveLength(2);
  });
});

describe('learnedWords', () => {
  const lex: Record<string, LexiconItem> = {
    'g.rule': item('g.rule', 'grammar', ar('بشوفك · بشوفو'), ['"אותך" ו"אותו" הן סיומת.\n{ar:بشوف} = אני רואה']),
    'c.a': item('c.a', 'chunk', ar('بشوفك'), ['אני רואה אותך']),
    'w.b': item('w.b', 'word', ar('ب'), ['ב']),
    'f.c': item('f.c', 'frame', ar('بدّي ___'), ['אני רוצה ___']),
  };
  it('lists the new words, chunks and frames in the lesson order', () => {
    expect(learnedWords(['c.a', 'w.b', 'f.c'], lex).map((i) => i.id)).toEqual(['c.a', 'w.b', 'f.c']);
  });
  it('leaves out a grammar item (a rule with an explanation, not a row of a word list) and an unknown id', () => {
    expect(learnedWords(['g.rule', 'c.a', 'w.zzz', 'w.b'], lex).map((i) => i.id)).toEqual(['c.a', 'w.b']);
    expect(learnedWords(['g.rule'], lex)).toEqual([]);
    expect(learnedWords([], lex)).toEqual([]);
  });
  it('gives no row with an explanation or markup of a rule for any lesson of the course (u35.l1: six words, not seven)', () => {
    for (const l of lessons) {
      const rows = learnedWords(l.newItems, lexicon);
      expect(rows.every((r) => r.kind !== 'grammar'), l.id).toBe(true);
      expect(rows.length, l.id).toBe(l.newItems.filter((id) => !id.startsWith('g.')).length);
    }
    const u35l1 = lessons.find((l) => l.id === 'u35.l1')!;
    expect(u35l1.newItems).toContain('g.object_suffix');
    expect(learnedWords(u35l1.newItems, lexicon).map((r) => r.id)).toEqual(u35l1.newItems.filter((id) => id !== 'g.object_suffix'));
  });
});

describe('reviewedWords (learner report 2026-12-20: a review end listed "new words")', () => {
  const lex = {
    'w.a': item('w.a', 'word', ar('أ'), ['א']),
    'w.b': item('w.b', 'word', ar('ب'), ['ב']),
    'c.c': item('c.c', 'chunk', ar('ج'), ['ג']),
    'w.d': item('w.d', 'word', ar('د'), ['ד']),
    'g.rule': item('g.rule', 'grammar', ar('{ar:x}'), ['כלל']),
  };

  it('counts each word once, first met first, without a grammar rule or an unknown id', () => {
    const grades = [
      { itemId: 'w.b', grade: 'good' as const },
      { itemId: 'g.rule', grade: 'good' as const },
      { itemId: 'w.a', grade: 'again' as const },
      { itemId: 'w.zz', grade: 'good' as const },
      { itemId: 'c.c', grade: 'hard' as const },
      { itemId: 'w.b', grade: 'again' as const },
    ];
    expect(reviewedWords(grades, [], lex).reviewed.map((w) => w.id)).toEqual(['w.b', 'w.a', 'c.c']);
  });

  it('knew: never missed and not met for the first time in the review', () => {
    const grades = [
      { itemId: 'w.a', grade: 'good' as const },
      { itemId: 'w.b', grade: 'again' as const },
      { itemId: 'c.c', grade: 'easy' as const },
      { itemId: 'w.d', grade: 'good' as const },
    ];
    expect(reviewedWords(grades, ['w.d'], lex).known.map((w) => w.id)).toEqual(['w.a', 'c.c']);
    expect(reviewedWords([], [], lex)).toEqual({ reviewed: [], known: [] });
  });
});

describe('accuracy framing', () => {
  it('uses the weekly report band edges', () => {
    expect(accuracyBandOf(0.5)).toBe('below');
    expect(accuracyBandOf(0.749)).toBe('below');
    expect(accuracyBandOf(0.75)).toBe('target');
    expect(accuracyBandOf(0.85)).toBe('target');
    expect(accuracyBandOf(0.851)).toBe('above');
    expect(accuracyBandOf(1)).toBe('above');
  });
  it('has one line per band, and promises harder lessons only when the challenge adapts', () => {
    expect(accuracyBandLineHe('below')).toBe('היה מאתגר, וזה בסדר: כך לומדים');
    expect(accuracyBandLineHe('target')).toBe('רמת קושי טובה ללמידה');
    expect(accuracyBandLineHe('above', 'adaptive')).toBe('היה קל: השיעורים הבאים יאתגרו יותר');
    expect(accuracyBandLineHe('above', 'gentle')).not.toContain('יאתגרו');
  });
});
