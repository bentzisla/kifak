import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { SELF_GRADED_WEIGHT } from '../challenge/controller';
import {
  advance,
  checkAnswer,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isSayLine,
  requeuesAfter,
  sayLineExercise,
  skipSpeakingFromHere,
  submit,
  testedItems,
  type Answer,
  type AnswerContext,
  type SimpleAnswer,
} from './index';

// ADR 0021: a dialogue `say` line shows only its Hebrew meaning; the learner says the line from memory, graded as `say_he_to_ar`.

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string, heTranslit = text): ArText => ({ ar: text, heTranslit });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.shukran', text: ar('شكرا', 'שוכראן') }),
    item({ id: 'w.katir', text: ar('كتير', 'כתיר') }),
    item({ id: 'c.shukran_katir', kind: 'chunk', text: ar('شكرا كتير', 'שוכראן כתיר') }),
    item({ id: 'w.ana', text: ar('أنا', 'אנא') }),
    item({ id: 'w.tamam', text: ar('تمام', 'תמאם'), acceptedVariants: ['تمم'] }),
    item({ id: 'w.marhaba', text: ar('مرحبا', 'מרחבא') }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const ctxF: AnswerContext = { addressGender: 'f', lexicon };
const open = { skipSpeaking: false, skipListening: false };
const mute = { skipSpeaking: true, skipListening: false };

type Line = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
const sayLine = (extra: Partial<Line> = {}): Line => ({ speaker: 'user', text: ar('شكرا كتير', 'שוכראן כתיר'), userTask: 'say', hintHe: 'תודה רבה', ...extra });
const speakLine = (text = ar('مرحبا', 'מרחבא')): Line => ({ speaker: 'user', text, userTask: 'speak', hintHe: 'שלום' });
const selectLine: Line = { speaker: 'user', text: ar('أنا'), userTask: 'select', options: [ar('أنا'), ar('تمام')], answer: 0 };
const partner: Line = { speaker: 'sara', text: ar('مرحبا', 'מרחבא') };
const dialogue = (...lines: Line[]): Exercise => ({ kind: 'dialogue', lines: [partner, ...lines] });
const one = (line: Line, answer: SimpleAnswer, c: AnswerContext = ctx) =>
  checkAnswer(dialogue(line), { kind: 'dialogue', lines: [answer] }, c).lines![0]!;
const stt = (transcript: string): SimpleAnswer => ({ kind: 'stt', transcript });
const self = (ok: boolean): SimpleAnswer => ({ kind: 'self', ok });
const typed = (text: string, mode: 'ar' | 'translit' = 'ar'): SimpleAnswer => ({ kind: 'typed', text, mode });
const gendered: ArText = {
  ar: 'أنا ولد',
  heTranslit: 'אנא וַלַד',
  byGender: { m: { ar: 'أنا ولد', heTranslit: 'אנא וַלַד' }, f: { ar: 'أنا بنت', heTranslit: 'אנא בִּנְת' } },
};
const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 't.l3', type: 'frame', newItems: [], reviewItems: [], exercises });
const gradeOf = (summary: ReturnType<typeof finishSession>, id: string) => summary.itemGrades.find((g) => g.itemId === id)?.grade;

describe('checkAnswer, a dialogue say line', () => {
  it('is correct from a transcript at score >= 0.8 against the text', () => {
    expect(one(sayLine(), stt('شكرا كتير')).verdict).toBe('correct');
    expect(one(sayLine(), stt('شكرا كتير')).correctAnswer).toEqual(ar('شكرا كتير', 'שוכראן כתיר'));
  });

  it('accepts every alsoAccept, gender-resolved, and the acceptedVariants of the lexicon item a text is', () => {
    const line = sayLine({ text: ar('تمام'), alsoAccept: [ar('شكرا'), gendered] });
    expect(one(line, stt('شكرا')).verdict).toBe('correct');
    expect(one(line, stt('تمم')).verdict).toBe('correct');
    expect(one(line, stt('أنا بنت'), ctxF).verdict).toBe('correct');
    expect(one(line, stt('أنا بنت')).verdict).toBe('wrong');
  });

  it('has no "almost": a half-heard answer is wrong and names the words that were not heard', () => {
    const r = one(sayLine(), stt('شكرا'));
    expect(r.verdict).toBe('wrong');
    expect(r.missed).toEqual({ text: 'شكرا كتير', indices: [1] });
  });

  it('self: correct or wrong as the learner says; dont_know is wrong', () => {
    expect(one(sayLine(), self(true)).verdict).toBe('correct');
    expect(one(sayLine(), self(false)).verdict).toBe('wrong');
    expect(one(sayLine(), { kind: 'dont_know' }).verdict).toBe('wrong');
  });

  it('typed (speaking off): Arabic or transliteration of the text or an alsoAccept, typo tolerance as type_ar', () => {
    const line = sayLine({ alsoAccept: [ar('شكرا', 'שוכראן')] });
    expect(one(line, typed('شكرا كتير')).verdict).toBe('correct');
    expect(one(line, typed('شكرا')).verdict).toBe('correct');
    expect(one(line, typed('שוכראן כתיר', 'translit')).verdict).toBe('correct');
    expect(one(line, typed('بيت')).verdict).toBe('wrong');
    // The answer shown is the line's own text, with its transliteration.
    expect(one(line, typed('بيت')).correctAnswer).toEqual(ar('شكرا كتير', 'שוכראן כתיר'));
  });

  it('a gendered line types the learner\'s own form', () => {
    const line = sayLine({ text: gendered, hintHe: '{אני ילד|אני ילדה}' });
    expect(one(line, typed('أنا بنت'), ctxF).verdict).toBe('correct');
    expect(one(line, typed('أنا بنت'), ctx).verdict).toBe('wrong');
  });

  it('a wrong typed answer blames the words it got wrong (decision D2)', () => {
    const line = sayLine({ text: ar('أنا شكرا كتير', 'אנא שוכראן כתיר') });
    expect(one(line, typed('أنا شكرا تمام')).blamed).toEqual({ text: 'انا شكرا كتير', indices: [2] });
  });

  it('the authored correct answer checks as correct for m and f', () => {
    const e = dialogue(sayLine({ text: gendered, hintHe: '{אני ילד|אני ילדה}' }), selectLine);
    for (const c of [ctx, ctxF]) expect(checkAnswer(e, correctAnswerFor(e, c), c).verdict).toBe('correct');
  });

  it('sayLineExercise is the say_he_to_ar the line is graded as; isSayLine names it', () => {
    expect(sayLineExercise(sayLine({ alsoAccept: [ar('شكرا')] }))).toEqual({
      kind: 'say_he_to_ar',
      promptHe: 'תודה רבה',
      target: ar('شكرا كتير', 'שוכראן כתיר'),
      alsoAccept: [ar('شكرا')],
    });
    expect(isSayLine(sayLine())).toBe(true);
    expect(isSayLine(speakLine())).toBe(false);
    expect(isSayLine({ ...sayLine(), speaker: 'sara' })).toBe(false);
  });

  it('tests the items of the text (not alsoAccept)', () => {
    expect(testedItems(dialogue(sayLine({ alsoAccept: [ar('أنا')] })), lexicon)).toEqual(['c.shukran_katir']);
  });
});

/** Play a lesson of one dialogue [partner, say line, select line]; the say line gets `answer` first, then the authored answer. */
function play(answer: SimpleAnswer, prefs = open, lines: Line[] = [sayLine(), selectLine]) {
  const lesson = lessonOf([dialogue(...lines)]);
  let s = createSession(lesson, prefs, {});
  const rest = lines.slice(1).map((l) => correctAnswerFor(dialogue(l), ctx)).flatMap((a) => (a.kind === 'dialogue' ? a.lines : []));
  const first = submit(s, { kind: 'dialogue', lines: [answer, ...rest] }, ctx);
  s = advance(first.state);
  let retries = 0;
  while (!isFinished(s)) {
    s = advance(submit(s, correctAnswerFor(current(s)!.exercise, ctx), ctx).state);
    retries++;
  }
  return { s, first, retries, summary: finishSession(s, lesson) };
}

describe('item outcomes and the lesson summary', () => {
  it('a transcript that passes is good (recall evidence) for the whole item and its words, and the dialogue is not re-queued', () => {
    const { summary, retries } = play(stt('شكرا كتير'));
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('good');
    expect(gradeOf(summary, 'w.katir')).toBe('good');
    expect(gradeOf(summary, 'w.shukran')).toBe('good');
    expect(retries).toBe(0);
    expect(summary.accuracy).toBe(1);
  });

  it('"I said it right" after the reveal grades the items hard and counts at half weight', () => {
    const { summary } = play(self(true));
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('hard');
    expect(gradeOf(summary, 'w.katir')).toBe('hard');
    expect(summary.accuracy).toBe(1);
    expect(summary.skillOutcomes).toEqual([
      { skill: 'speaking', firstTryCorrect: true, weight: SELF_GRADED_WEIGHT, production: true },
      { skill: 'recognition', firstTryCorrect: true, weight: 1 },
    ]);
  });

  it('a wrong transcript: again for the whole item and the missed words, hard for the rest', () => {
    const { summary } = play(stt('شكرا'));
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(gradeOf(summary, 'w.katir')).toBe('again');
    expect(gradeOf(summary, 'w.shukran')).toBe('hard');
  });

  it.each([
    ['self wrong', self(false)],
    ['dont_know', { kind: 'dont_know' } as SimpleAnswer],
  ])('%s: again for the whole item, hard for its words', (_, answer) => {
    const { summary } = play(answer);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(gradeOf(summary, 'w.katir')).toBe('hard');
  });

  it('a wrong say line re-queues the dialogue at the end of the lesson; the lapse stays graded', () => {
    const { first, retries, summary } = play({ kind: 'dont_know' });
    expect(first.result.verdict).toBe('wrong');
    expect(first.state.queue).toEqual([{ slot: 0, attempt: 0 }, { slot: 0, attempt: 1 }]);
    expect(first.state.completedGraded).toBe(0);
    expect(retries).toBe(1);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(summary.accuracy).toBe(0);
  });

  it('a wrong select line is fixed in place: the dialogue is wrong but not re-queued', () => {
    const e = dialogue(sayLine(), selectLine);
    const result = checkAnswer(e, { kind: 'dialogue', lines: [stt('شكرا كتير'), { kind: 'choice', index: 1 }] }, ctx);
    expect(result.verdict).toBe('wrong');
    expect(requeuesAfter(e, result)).toBe(false);
    const missed = checkAnswer(e, { kind: 'dialogue', lines: [stt('بيت'), { kind: 'choice', index: 0 }] }, ctx);
    expect(requeuesAfter(e, missed)).toBe(true);
    // Every other kind keeps its rule.
    expect(requeuesAfter({ kind: 'type_ar', promptHe: 'x', answers: ['أنا'] }, { verdict: 'wrong' })).toBe(true);
    expect(requeuesAfter({ kind: 'match_pairs', pairs: [] }, { verdict: 'wrong' })).toBe(false);
  });

  it('a hint taken on the hintHe grades the items it showed hard (ADR 0020 §5)', () => {
    const lesson = lessonOf([dialogue(sayLine())]);
    const s = advance(submit(createSession(lesson, open, {}), { kind: 'dialogue', lines: [stt('شكرا كتير')] }, ctx, undefined, { hintedItems: ['w.katir'] }).state);
    const summary = finishSession(s, lesson);
    expect(gradeOf(summary, 'w.katir')).toBe('hard');
    expect(gradeOf(summary, 'w.shukran')).toBe('good');
  });

  it('a said line counts as spoken aloud', () => {
    expect(play(stt('شكرا كتير')).summary.spokenAnswers).toBe(1);
  });
});

describe('speaking off (ADR 0021 §2 step 4)', () => {
  it('a dialogue with a say line stays in the lesson; one with only speak lines is dropped as before', () => {
    const lesson = lessonOf([dialogue(sayLine(), speakLine()), dialogue(speakLine())]);
    const s = createSession(lesson, mute, {});
    expect(s.exercises.map((x) => x.authoredIndex)).toEqual([0]);
    expect(s.totalGraded).toBe(1);
  });

  it('the say line is typed (production, not spoken); the speak line is skipped', () => {
    const lesson = lessonOf([dialogue(sayLine(), speakLine())]);
    let s = createSession(lesson, mute, {});
    s = advance(submit(s, { kind: 'dialogue', lines: [typed('شكرا كتير'), { kind: 'skipped' }] }, ctx).state);
    const summary = finishSession(s, lesson);
    expect(summary.skillOutcomes).toEqual([{ skill: 'production', firstTryCorrect: true, weight: 1, production: true }]);
    expect(summary.spokenAnswers).toBe(0);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('good');
  });

  it('a wrong typed line is again and re-queues the dialogue', () => {
    const { summary, retries } = play(typed('بيت'), mute, [sayLine()]);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(retries).toBe(1);
  });

  it('skipSpeakingFromHere keeps a dialogue with a say line', () => {
    const lesson = lessonOf([dialogue(sayLine(), speakLine())]);
    const s = skipSpeakingFromHere(createSession(lesson, open, {}));
    expect(s.queue).toHaveLength(1);
    expect(s.totalGraded).toBe(1);
  });
});

describe('mistake types', () => {
  it('a wrong typed say line that is another item is a confusion', () => {
    const lesson = lessonOf([dialogue(sayLine({ text: ar('تمام') }))]);
    const s = submit(createSession(lesson, mute, {}), { kind: 'dialogue', lines: [typed('مرحبا')] }, ctx).state;
    expect(s.itemOutcomes['w.tamam']?.mistake).toEqual({ type: 'confusion', otherItemId: 'w.marhaba' });
  });

  it('a wrong transcript is classified too', () => {
    const lesson = lessonOf([dialogue(sayLine({ text: ar('تمام') }))]);
    const s = submit(createSession(lesson, open, {}), { kind: 'dialogue', lines: [stt('مرحبا')] }, ctx).state;
    expect(s.itemOutcomes['w.tamam']?.mistake).toEqual({ type: 'confusion', otherItemId: 'w.marhaba' });
  });

  it('answer shapes the line does not take throw', () => {
    expect(() => one(sayLine(), { kind: 'choice', index: 0 } as Answer as SimpleAnswer)).toThrow();
  });
});
