import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { advance, correctAnswerFor, createSession, current, EVIDENCE_OF_KIND, finishSession, isFinished, isGraded, submit, type Answer, type AnswerContext } from './index';

/* ADR 0019 §3: a right answer grades by the kind of evidence it is (recall, recognition, repetition). */

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item({ id: 'w.shway', text: ar('شوي') }), item({ id: 'w.ana', text: ar('أنا') })].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const typeAr: Exercise = { kind: 'type_ar', promptHe: 'קצת', answers: ['شوي'] };
const translate: Exercise = { kind: 'translate_select', promptHe: 'קצת', options: [ar('شوي'), ar('أنا')], answer: 0 };
const listen: Exercise = { kind: 'listen_select', prompt: 'w.shway', options: ['קצת', 'אני'], answer: 0 };
const speak: Exercise = { kind: 'speak', target: ar('شوي') } as Exercise;
const typeTranslit: Exercise = { kind: 'type_translit', prompt: ar('شوي'), answers: ['شوي'] };

/** Plays every exercise right (or with `answers[i]` on its first showing) and returns the grade of each item. */
function grades(exercises: Exercise[], newItems: string[] = [], answers: (Answer | undefined)[] = []): Record<string, string> {
  const lesson: Lesson = { id: 't.l2', type: 'frame', newItems, reviewItems: [], exercises };
  let s = createSession(lesson, open);
  let i = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const given = cur.isRetry ? undefined : answers[i++];
      s = submit(s, given ?? correctAnswerFor(cur.exercise, ctx), ctx).state;
    }
    s = advance(s);
  }
  return Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]));
}

describe('grades by kind of evidence (ADR 0019 §3)', () => {
  it('maps the kinds', () => {
    expect(EVIDENCE_OF_KIND.translate_select).toBe('recognition');
    expect(EVIDENCE_OF_KIND.speak).toBe('repetition');
    expect(EVIDENCE_OF_KIND.type_ar).toBeUndefined(); // recall, the default
  });
  it('recall is good', () => {
    expect(grades([typeAr])['w.shway']).toBe('good');
  });
  it('recognition alone is hard', () => {
    expect(grades([translate])['w.shway']).toBe('hard');
    expect(grades([listen])['w.shway']).toBe('hard');
  });
  it('recognition and recall in one session is good', () => {
    expect(grades([listen, typeAr])['w.shway']).toBe('good');
  });
  it('a new item of the lesson is good after recognition only: its intro card was the first exposure', () => {
    expect(grades([listen], ['w.shway'])['w.shway']).toBe('good');
  });
  it('a clean pass of a repetition kind grades nothing', () => {
    expect(grades([speak])['w.shway']).toBeUndefined();
    expect(grades([typeTranslit])['w.shway']).toBeUndefined();
    expect(grades([speak, translate])['w.shway']).toBe('hard');
  });
  it('a wrong answer is evidence in every kind', () => {
    expect(grades([translate], [], [{ kind: 'choice', index: 1 }])['w.shway']).toBe('again');
    expect(grades([speak], [], [{ kind: 'self', ok: false }])['w.shway']).toBe('again');
  });
  it('dialogue lines go by their task: select is recognition, tiles are recall', () => {
    const line = (userTask: 'select' | 'tile_build'): Exercise =>
      ({
        kind: 'dialogue',
        lines: [
          userTask === 'select'
            ? { speaker: 'user', text: ar('شوي'), userTask, options: [ar('شوي'), ar('أنا')], answer: 0 }
            : { speaker: 'user', text: ar('شوي'), userTask, tiles: ['شوي', 'أنا'] },
        ],
      }) as Exercise;
    expect(grades([line('select')])['w.shway']).toBe('hard');
    expect(grades([line('tile_build')])['w.shway']).toBe('good');
  });
});
