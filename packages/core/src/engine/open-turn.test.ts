import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, LexiconItem } from '@app/content-schema';
import { knownWordTokens, openTurnPasses, scoreOpenTurn } from '../answer-match';
import { checkAnswer, correctAnswerFor, testedItemsOfDialogueLine, type AnswerContext, type SimpleAnswer } from './index';
import { checkpointLesson } from './checkpoint';

// I44 (ADR 0027 recommendation 6): an unscripted checkpoint turn. The learner answers in their own words; any answer of
// at least three words, two of them words the course uses, passes. `text` is only a model answer.

function item(id: string, text: ArText): LexiconItem {
  return { id, kind: 'word', text, he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' };
}
const ar = (text: string, heTranslit: string): ArText => ({ ar: text, heTranslit });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item('w.rihit', ar('رحت', 'רֻחְת')),
    item('w.bahr', ar('بحر', 'בַּחְר')),
    item('w.mbareh', ar('مبارح', 'מְבַּארֵח')),
    item('w.mneeh', ar('منيح', 'מְנִיח')),
    item('w.ana', ar('أنا', 'אַנַא')),
  ].map((i) => [i.id, i]),
);
const words = knownWordTokens(lexicon);
const ctx: AnswerContext = { addressGender: 'f', lexicon };

type Line = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];
const openLine: Line = { speaker: 'user', text: ar('مبارح رحت على البحر', 'מְבַּארֵח רֻחְת עַלַא אִלְבַּחְר'), userTask: 'say', hintHe: 'ספרו מה עשיתם', open: true };
const dialogue: Exercise = { kind: 'dialogue', lines: [{ speaker: 'karim', text: ar('شو عملت؟', 'שוּ עִמִלְת?') }, openLine] };
const one = (a: SimpleAnswer) => checkAnswer(dialogue, { kind: 'dialogue', lines: [a] }, ctx).lines![0]!;

describe('openTurnPasses', () => {
  it('passes three words, two of them course words, with clitics taken off', () => {
    expect(openTurnPasses('أنا رحت عالبحر', words)).toBe(true);
    expect(openTurnPasses('وأنا رحت', words)).toBe(false); // two words
    expect(openTurnPasses('كلام ما بعرفه هون', words)).toBe(false); // no course words
    expect(openTurnPasses('مبارح كان منيح كتير', words)).toBe(true);
  });
  it('reads Hebrew transliteration too', () => {
    expect(openTurnPasses('אנא רוחת לבחר', words, 'translit')).toBe(true);
  });
  it('scores a transcript with no missed words', () => {
    expect(scoreOpenTurn('أنا رحت عالبحر', words)).toMatchObject({ verdict: 'correct', missedTokens: [] });
    expect(scoreOpenTurn('منيح', words).verdict).toBe('wrong');
  });
});

describe('an open dialogue line', () => {
  it('accepts an answer other than the model, spoken or typed', () => {
    expect(one({ kind: 'stt', transcript: 'أنا رحت على البحر مبارح' }).verdict).toBe('correct');
    expect(one({ kind: 'stt', transcript: 'منيح منيح منيح' }).verdict).toBe('correct');
    expect(one({ kind: 'typed', mode: 'ar', text: 'مبارح كنت منيح' }).verdict).toBe('correct');
    expect(one({ kind: 'stt', transcript: 'آه' }).verdict).toBe('wrong');
    expect(one({ kind: 'self', ok: true }).verdict).toBe('correct');
    expect(one({ kind: 'dont_know' }).verdict).toBe('wrong');
  });
  it('the model answer passes, and the line tests no item', () => {
    expect(checkAnswer(dialogue, correctAnswerFor(dialogue, ctx), ctx).verdict).toBe('correct');
    expect(testedItemsOfDialogueLine(openLine, lexicon)).toEqual([]);
  });
  it('a checkpoint keeps it as a say line', () => {
    const lesson = checkpointLesson({ id: 'u99', newItems: [], checkpoint: { promptHe: 'x', rubricHe: [], turns: [{ ...openLine, userTask: 'speak' }] } })!;
    const ex = lesson.exercises[0]!;
    expect(ex.kind === 'dialogue' && ex.lines[0]).toMatchObject({ userTask: 'say', open: true });
  });
});
