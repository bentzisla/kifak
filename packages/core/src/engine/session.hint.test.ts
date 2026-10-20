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
