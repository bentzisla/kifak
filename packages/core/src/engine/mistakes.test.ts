import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { classifyMistake, containsMsa, type MistakeContext } from './mistakes';
import { advance, createSession, current, finishSession, isFinished, isGraded, submit, type Answer, type SessionOptions } from './index';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: [over.id], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: `t-${text}` });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.bait', text: ar('بيت'), he: ['בית'] }),
    item({ id: 'w.bint', text: ar('بنت'), he: ['בת'] }),
    item({ id: 'w.kalb', text: ar('كلب'), he: ['כלב'] }),
    item({ id: 'w.kbir', text: ar('كبير'), he: ['גדול'] }),
    item({
      id: 'w.taal',
      text: { ar: 'تعال', heTranslit: 'תעאל', byGender: { f: { ar: 'تعالي', heTranslit: 'תעאלי' } } },
      he: ['בוא'],
    }),
    item({ id: 'w.shu', text: ar('شو'), he: ['מה'] }),
  ].map((i) => [i.id, i]),
);
const ctx: MistakeContext = { addressGender: 'm', lexicon, msaForms: ['ماذا', 'لا يوجد'] };
const wrong = { verdict: 'wrong' as const };

describe('classifyMistake (ADR 0018 §2)', () => {
  const select: Exercise = { kind: 'translate_select', promptHe: 'בית', options: [ar('بيت'), ar('بنت'), ar('كلب')], answer: 0 };

  it('a chosen option that is another lexicon item is a confusion with that item', () => {
    expect(classifyMistake(select, { kind: 'choice', index: 1 }, wrong, ['w.bait'], ctx)).toEqual({ type: 'confusion', otherItemId: 'w.bint', itemId: 'w.bait' });
  });

  it('a Hebrew option is matched by meaning', () => {
    const listen: Exercise = { kind: 'listen_select', prompt: 'w.bait', options: ['בית', 'בת', 'משהו'], answer: 0 };
    expect(classifyMistake(listen, { kind: 'choice', index: 1 }, wrong, ['w.bait'], ctx)).toMatchObject({ type: 'confusion', otherItemId: 'w.bint' });
    expect(classifyMistake(listen, { kind: 'choice', index: 2 }, wrong, ['w.bait'], ctx)).toEqual({ type: 'other' });
  });

  it('typed Arabic or transliteration of another item is a confusion', () => {
    const type: Exercise = { kind: 'type_ar', promptHe: 'בית', answers: ['بيت'] };
    expect(classifyMistake(type, { kind: 'typed', mode: 'ar', text: 'بنت' }, wrong, ['w.bait'], ctx)).toMatchObject({ type: 'confusion', otherItemId: 'w.bint' });
    expect(classifyMistake(type, { kind: 'typed', mode: 'translit', text: 't-كلب' }, wrong, ['w.bait'], ctx)).toMatchObject({ type: 'confusion', otherItemId: 'w.kalb' });
  });

  it('no blamed item means no confusion', () => {
    expect(classifyMistake(select, { kind: 'choice', index: 1 }, wrong, [], ctx)).toEqual({ type: 'other' });
  });

  it('the other byGender form is a gender slip, in typing, speech and choices', () => {
    const type: Exercise = { kind: 'type_ar', promptHe: 'בוא', answers: ['تعال'], answersByGender: { m: ['تعال'], f: ['تعالي'] } };
    expect(classifyMistake(type, { kind: 'typed', mode: 'ar', text: 'تعالي' }, wrong, ['w.taal'], ctx)).toEqual({ type: 'gender' });
    // From the blamed item's own byGender, without answersByGender.
    const plain: Exercise = { kind: 'type_ar', promptHe: 'בוא', answers: ['تعال'] };
    expect(classifyMistake(plain, { kind: 'typed', mode: 'ar', text: 'تعالي' }, wrong, ['w.taal'], ctx)).toEqual({ type: 'gender' });
    const say: Exercise = { kind: 'say_he_to_ar', promptHe: 'בוא', target: lexicon['w.taal']!.text };
    expect(classifyMistake(say, { kind: 'stt', transcript: 'تعالي' }, wrong, ['w.taal'], ctx)).toEqual({ type: 'gender' });
    const translit: Exercise = { kind: 'type_translit', prompt: lexicon['w.taal']!.text, answers: ['תעאל'] };
    expect(classifyMistake(translit, { kind: 'typed', mode: 'translit', text: 'תעאלי' }, wrong, ['w.taal'], ctx)).toEqual({ type: 'gender' });
    const choose: Exercise = { kind: 'translate_select', promptHe: 'בוא', options: [lexicon['w.taal']!.text, ar('تعالي'), ar('بيت')], answer: 0 };
    expect(classifyMistake(choose, { kind: 'choice', index: 1 }, wrong, ['w.taal'], ctx)).toEqual({ type: 'gender' });
  });

  it('the right tiles in a wrong order are an order mistake', () => {
    const build: Exercise = { kind: 'tile_build', promptHe: 'כלב גדול', answer: ar('كلب كبير'), distractors: ['بيت'] };
    expect(classifyMistake(build, { kind: 'tiles', tiles: ['كبير', 'كلب'] }, wrong, [], ctx)).toEqual({ type: 'order' });
    const he: Exercise = { kind: 'tile_build_he', prompt: ar('كلب كبير'), answerHe: 'כלב גדול', distractorsHe: ['בית'] };
    expect(classifyMistake(he, { kind: 'tiles', tiles: ['גדול', 'כלב'] }, wrong, [], ctx)).toEqual({ type: 'order' });
  });

  it('a distractor tile that is an item, in place of a tested word, is a confusion with that item', () => {
    const build: Exercise = { kind: 'tile_build', promptHe: 'כלב גדול', answer: ar('كلب كبير'), distractors: ['بيت'] };
    expect(classifyMistake(build, { kind: 'tiles', tiles: ['بيت', 'كبير'] }, wrong, ['w.kbir', 'w.kalb'], ctx)).toEqual({
      type: 'confusion',
      otherItemId: 'w.bait',
      itemId: 'w.kalb',
    });
  });

  it('an MSA form in a typed or spoken answer is msa', () => {
    const type: Exercise = { kind: 'type_ar', promptHe: 'מה', answers: ['شو'] };
    expect(classifyMistake(type, { kind: 'typed', mode: 'ar', text: 'ماذا' }, wrong, ['w.shu'], ctx)).toEqual({ type: 'msa' });
    const speak: Exercise = { kind: 'speak', target: ar('شو') };
    expect(classifyMistake(speak, { kind: 'stt', transcript: 'ماذا تريد' }, wrong, ['w.shu'], ctx)).toEqual({ type: 'msa' });
    expect(classifyMistake(type, { kind: 'typed', mode: 'ar', text: 'ماذا' }, wrong, ['w.shu'], { ...ctx, msaForms: undefined })).toEqual({ type: 'other' });
  });

  it('dont_know, a self-assessed miss, a skip and a right answer are not classified', () => {
    expect(classifyMistake(select, { kind: 'dont_know' }, wrong, ['w.bait'], ctx)).toBeUndefined();
    const speak: Exercise = { kind: 'speak', target: ar('شو') };
    expect(classifyMistake(speak, { kind: 'self', ok: false }, wrong, ['w.shu'], ctx)).toBeUndefined();
    expect(classifyMistake(speak, { kind: 'skipped' }, { verdict: 'correct', skipped: true }, ['w.shu'], ctx)).toBeUndefined();
    expect(classifyMistake(select, { kind: 'choice', index: 0 }, { verdict: 'correct' }, ['w.bait'], ctx)).toBeUndefined();
  });

  it('containsMsa matches whole-word sequences in any spelling', () => {
    expect(containsMsa('هون لا يوجد اشي', ['لا يوجد'])).toBe(true);
    expect(containsMsa('لا', ['لا يوجد'])).toBe(false);
    expect(containsMsa('ماذاك', ['ماذا'])).toBe(false);
  });
});

describe('session item outcomes carry the signals', () => {
  const open = { skipSpeaking: false, skipListening: false };
  const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 't.l2', type: 'frame', newItems: [], reviewItems: [], exercises });

  function play(lesson: Lesson, firsts: Answer[], opts: SessionOptions = {}) {
    let s = createSession(lesson, open, opts);
    let i = 0;
    while (!isFinished(s)) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) s = submit(s, cur.isRetry ? correctOf(cur.exercise) : firsts[i++]!, ctx).state;
      s = advance(s);
    }
    return finishSession(s, lesson);
  }
  const correctOf = (e: Exercise): Answer => ('answer' in e && typeof e.answer === 'number' ? { kind: 'choice', index: e.answer } : { kind: 'dont_know' });

  it('a wrong first try puts the mistake on the again grade; the retry adds none', () => {
    const lesson = lessonOf([{ kind: 'translate_select', promptHe: 'בית', options: [ar('بيت'), ar('بنت')], answer: 0 }]);
    const summary = play(lesson, [{ kind: 'choice', index: 1 }]);
    // Wrong only in a choice: `recognitionOnly` (a likely mis-tap on a well-known word, bug hunt 2026-11-29).
    expect(summary.itemGrades).toEqual([{ itemId: 'w.bait', grade: 'again', recognitionOnly: true, mistake: { type: 'confusion', otherItemId: 'w.bint' } }]);
  });

  it('the msa forms come from the session options', () => {
    const lesson = lessonOf([{ kind: 'type_ar', promptHe: 'מה', answers: ['شو'] }]);
    let s = createSession(lesson, open, { msaForms: ['ماذا'] });
    s = submit(s, { kind: 'typed', mode: 'ar', text: 'ماذا' }, ctx).state;
    expect(s.itemOutcomes['w.shu']?.mistake).toEqual({ type: 'msa' });
    let t = createSession(lesson, open);
    t = submit(t, { kind: 'typed', mode: 'ar', text: 'ماذا' }, ctx).state;
    expect(t.itemOutcomes['w.shu']?.mistake).toEqual({ type: 'other' });
  });

  it('a first-try correct choice next to the confusion partner records the contrast', () => {
    const lesson = lessonOf([{ kind: 'translate_select', promptHe: 'בית', options: [ar('بيت'), ar('بنت')], answer: 0 }]);
    const partners = { 'w.bait': ['w.bint'], 'w.bint': ['w.bait'] };
    expect(play(lesson, [{ kind: 'choice', index: 0 }], { contrastPartners: partners }).itemGrades).toEqual([{ itemId: 'w.bait', grade: 'hard', recognitionOnly: true, contrast: 'w.bint' }]); // a choice is recognition (ADR 0019 §3)
    expect(play(lesson, [{ kind: 'choice', index: 0 }]).itemGrades).toEqual([{ itemId: 'w.bait', grade: 'hard', recognitionOnly: true }]);
  });

  it('a remedy card opens the session, before the warm-up, ungraded', () => {
    const lesson = lessonOf([{ kind: 'translate_select', promptHe: 'בית', options: [ar('بيت'), ar('بنت')], answer: 0 }]);
    const card: Exercise = { kind: 'tip_card', titleHe: 'ב', bodyHe: 'גוף' };
    const warm: Exercise = { kind: 'translate_select', promptHe: 'כלב', options: [ar('كلب'), ar('بنت')], answer: 0 };
    const s = createSession(lesson, open, { remedy: { exercise: card, key: 'u01.l1#3', lessonId: 'u01.l1' }, warmup: [warm] });
    expect(current(s)).toMatchObject({ exercise: card, remedy: { key: 'u01.l1#3', lessonId: 'u01.l1' } });
    expect(s.totalGraded).toBe(2);
    expect(createSession(lesson, open, { remedy: { exercise: warm, key: 'x', lessonId: 'u01.l1' } }).exercises).toHaveLength(1);
  });
});
