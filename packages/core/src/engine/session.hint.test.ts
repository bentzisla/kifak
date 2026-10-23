import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { advance, createSession, finishSession, submit, type Answer, type AnswerContext } from './index';

// ADR 0020 §3: a correct answer found with a hint grades its items `hard`, is no first-try success for the skill
// outcomes, records no latency and holds the correct run. Accuracy and the verdict are those of the answer.

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string): ArText => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item({ id: 'w.hon', text: ar('هون'), he: ['פה'] }), item({ id: 'w.ahwe', text: ar('قهوة'), he: ['קפה'] })].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const prefs = { skipSpeaking: false, skipListening: false };

const readSelect: Exercise = { kind: 'read_select', prompt: ar('هون'), options: ['פה', 'שם'], answer: 0 };
const typeAr: Exercise = { kind: 'type_ar', promptHe: 'קפה', answers: ['قهوة'] };
// I10: speak_respond's "הצגת התשובה" before the attempt is submitted as `{ hinted: true }`.
const speakRespond: Exercise = { kind: 'speak_respond', questionAudio: ar('شو بدك'), promptHe: 'מה תרצה?', expected: [ar('قهوة')] };
const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 't.l1', type: 'frame', newItems: [], reviewItems: [], exercises });
const timing = { shownAt: 0, answeredAt: 2_000 };

function play(exercise: Exercise, answer: Answer, hinted: boolean) {
  const lesson = lessonOf([exercise]);
  const r = submit(createSession(lesson, prefs, {}), answer, ctx, timing, { hinted });
  return { ...r, summary: finishSession(advance(r.state), lesson) };
}
const gradeOf = (summary: ReturnType<typeof finishSession>, id: string) => summary.itemGrades.find((g) => g.itemId === id)?.grade;
// A recognition pass is `hard` + `recognitionOnly` (ADR 0019 §3: the applier makes it `good` for a learning card); recall is `good`.
const passOf = (summary: ReturnType<typeof finishSession>, id: string) => {
  const g = summary.itemGrades.find((x) => x.itemId === id);
  return g?.recognitionOnly ? 'good' : g?.grade;
};

describe.each([
  ['read_select', readSelect, { kind: 'choice', index: 0 } as Answer, 'w.hon', { kind: 'choice', index: 1 } as Answer],
  ['type_ar', typeAr, { kind: 'typed', text: 'قهوة' } as Answer, 'w.ahwe', { kind: 'typed', text: 'شاي' } as Answer],
  ['speak_respond', speakRespond, { kind: 'stt', transcript: 'قهوة' } as Answer, 'w.ahwe', { kind: 'self', ok: false } as Answer],
] as const)('%s with a hint', (_name, exercise, right, id, wrong) => {
  it('without a hint the item grades good', () => {
    const { summary, state } = play(exercise, right, false);
    expect(passOf(summary, id)).toBe('good');
    expect(state.correctRun).toBe(1);
  });

  it('a hinted correct answer grades hard, is no first-try success and holds the run; accuracy stays', () => {
    const { result, summary, state } = play(exercise, right, true);
    expect(result.verdict).toBe('correct');
    expect(gradeOf(summary, id)).toBe('hard');
    expect(passOf(summary, id)).toBe('hard'); // a hard that stays hard, whatever the card's state
    expect(state.firstTry[0]).toBe('correct');
    expect(state.firstTryInfo[0]!.hinted).toBe(true);
    expect(state.correctRun).toBe(0);
    expect(summary.accuracy).toBe(1);
    expect(summary.skillOutcomes?.every((o) => !o.firstTryCorrect)).toBe(true);
    expect(summary.latencies ?? []).toEqual([]);
  });

  it('a hinted wrong answer is just wrong', () => {
    const { summary, state } = play(exercise, wrong, true);
    expect(gradeOf(summary, id)).toBe('again');
    expect(state.firstTryInfo[0]!.hinted).toBeUndefined();
  });
});

describe('speak_respond with the answer shown (I10)', () => {
  it('"I said it right" after the answer was shown is hard too, and no first-try success', () => {
    const { summary, state } = play(speakRespond, { kind: 'self', ok: true }, true);
    expect(gradeOf(summary, 'w.ahwe')).toBe('hard');
    expect(state.firstTryInfo[0]!.hinted).toBe(true);
    expect(summary.skillOutcomes?.every((o) => !o.firstTryCorrect)).toBe(true);
  });
});

describe('production hints cost the items they showed (ADR 0020 §5)', () => {
  const lex: Record<string, LexiconItem> = {
    ...lexicon,
    'w.bidd': item({ id: 'w.bidd', text: ar('بدّي'), he: ['אני רוצה'] }),
  };
  const c: AnswerContext = { addressGender: 'm', lexicon: lex };
  const sentence: Exercise = { kind: 'type_ar', promptHe: 'אני רוצה קפה', answers: ['بدّي قهوة'] };
  const right = { kind: 'typed', text: 'بدّي قهوة', mode: 'ar' } as Answer;
  function run(hintedItems?: string[]) {
    const lesson = lessonOf([sentence]);
    const r = submit(createSession(lesson, prefs, {}), right, c, timing, hintedItems ? { hintedItems } : undefined);
    return { ...r, summary: finishSession(advance(r.state), lesson) };
  }

  it('the revealed item is hard, the item produced unaided keeps good', () => {
    const { summary, state } = run(['w.ahwe']);
    expect(gradeOf(summary, 'w.ahwe')).toBe('hard');
    expect(gradeOf(summary, 'w.bidd')).toBe('good');
    expect(state.firstTryInfo[0]!.hinted).toBe(true);
    expect(state.correctRun).toBe(0);
    expect(summary.hinted).toBe(true);
  });

  it('revealing everything is copying: every item hard, none with recall', () => {
    const { summary } = run(['w.ahwe', 'w.bidd']);
    expect(gradeOf(summary, 'w.ahwe')).toBe('hard');
    expect(gradeOf(summary, 'w.bidd')).toBe('hard');
    expect(summary.itemGrades.every((g) => !g.recognitionOnly)).toBe(true);
  });

  it('a hint costs the +5 for 100%, and the production +1; accuracy stays 1', () => {
    const plain = run().summary;
    const hinted = run(['w.ahwe']).summary;
    expect(plain.accuracy).toBe(1);
    expect(hinted.accuracy).toBe(1);
    expect(plain.xp - hinted.xp).toBe(5 + 1);
  });
});
