import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { advance, createSession, finishSession, isFinished, requeuesWhenWrong, submit, type AnswerContext } from './index';

const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    ['w.shway', 'شوي'],
    ['w.ana', 'أنا'],
    ['w.shukran', 'شكرا'],
  ].map(([id, text]) => [
    id!,
    { id: id!, kind: 'word', he: ['x'], text: ar(text!), audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' } as LexiconItem,
  ]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const dialogue: Exercise = {
  kind: 'dialogue',
  lines: [
    { speaker: 'samira', text: ar('مرحبا') },
    { speaker: 'user', text: ar('شوي'), userTask: 'select', options: [ar('شوي'), ar('أنا')], answer: 0 },
    { speaker: 'user', text: ar('شكرا'), userTask: 'select', options: [ar('شكرا'), ar('أنا')], answer: 0 },
  ],
};
const select: Exercise = { kind: 'translate_select', promptHe: 'x', options: [ar('مرحبا'), ar('شكرا')], answer: 0 };
const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 'u01.l2', type: 'real_life', newItems: [], reviewItems: [], exercises });

describe('which kinds a wrong verdict re-queues', () => {
  it('a dialogue and a story are fixed in place by the player, so they are never replayed; match_pairs is not either', () => {
    expect(requeuesWhenWrong('dialogue')).toBe(false);
    expect(requeuesWhenWrong('story')).toBe(false);
    expect(requeuesWhenWrong('match_pairs')).toBe(false);
  });

  it('every other kind is re-queued at the end', () => {
    for (const k of ['translate_select', 'speak', 'speak_respond', 'say_he_to_ar', 'tile_build', 'type_ar', 'listen_select'] as const) {
      expect(requeuesWhenWrong(k)).toBe(true);
    }
  });
});

describe('a dialogue with a wrong learner line', () => {
  it('is not re-queued: the queue keeps its length and the lesson ends after it', () => {
    const lesson = lessonOf([dialogue]);
    const r = submit(createSession(lesson, open), { kind: 'dialogue', lines: [{ kind: 'choice', index: 1 }, { kind: 'choice', index: 0 }] }, ctx);
    expect(r.result.verdict).toBe('wrong');
    expect(r.result.lines?.map((l) => l.verdict)).toEqual(['wrong', 'correct']);
    expect(r.state.queue).toHaveLength(1);
    expect(isFinished(advance(r.state))).toBe(true);
  });

  it('still counts as not first-try (accuracy) and blames only the missed line items', () => {
    const lesson = lessonOf([dialogue, select]);
    let s = submit(createSession(lesson, open), { kind: 'dialogue', lines: [{ kind: 'choice', index: 1 }, { kind: 'choice', index: 0 }] }, ctx).state;
    expect(s.completedGraded).toBe(1); // the dialogue is done, not waiting for a replay
    expect(s.itemOutcomes['w.shway']).toMatchObject({ wrong: true });
    expect(s.itemOutcomes['w.shukran']).not.toMatchObject({ wrong: true });
    s = advance(s);
    s = advance(submit(s, { kind: 'choice', index: 0 }, ctx).state);
    expect(isFinished(s)).toBe(true);
    const sum = finishSession(s, lesson);
    expect(sum.graded).toBe(2);
    expect(sum.firstTryCorrect).toBe(1);
  });

  it('a perfect dialogue is unchanged', () => {
    const lesson = lessonOf([dialogue]);
    const s = submit(createSession(lesson, open), { kind: 'dialogue', lines: [{ kind: 'choice', index: 0 }, { kind: 'choice', index: 0 }] }, ctx).state;
    expect(finishSession(advance(s), lesson).accuracy).toBe(1);
  });
});
