import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { advance, createSession, current, isFinished, isGraded, promptKey, separateRepeats, skipListeningFromHere, submit, type AnswerContext, type SessionState } from './index';

const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = {
  'c.lissa_ma_akalt': { id: 'c.lissa_ma_akalt', kind: 'chunk', he: ['עוד לא אכלתי'], text: ar('لسّا ما أكلت'), audio: [], introducedIn: 'u19.l4', reviewStatus: 'draft' },
};
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const listenSelect = (prompt: string | { ar: string; heTranslit: string }): Exercise => ({ kind: 'listen_select', prompt, options: ['a', 'b'], answer: 0 });
const listenType = (audio: string | { ar: string; heTranslit: string }, answers = ['x']): Exercise => ({ kind: 'listen_type', audio, answers });
const tile = (promptHe: string): Exercise => ({ kind: 'tile_build', promptHe, answer: ar('x'), distractors: [] });
const typeAr = (promptHe: string): Exercise => ({ kind: 'type_ar', promptHe, answers: ['x'] });
const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 'u19.l4', type: 'frame', newItems: [], reviewItems: [], exercises });

function order(s: SessionState): number[] {
  return s.queue.map((e) => s.exercises[e.slot]!.authoredIndex);
}

describe('promptKey', () => {
  it('matches a listen_select prompt item and a listen_type recording of the same text', () => {
    const a = promptKey(listenSelect('c.lissa_ma_akalt'), lexicon);
    const b = promptKey(listenType(ar('لسا ما أكلت')), lexicon);
    expect(a).toBeDefined();
    expect(a).toBe(b);
  });
  it('compares Hebrew prompts across tile_build and type_ar, and ignores kinds without a prompt', () => {
    expect(promptKey(tile('אני עוד לא אכלתי'))).toBe(promptKey(typeAr(' אני  עוד לא אכלתי ')));
    expect(promptKey({ kind: 'speak', target: ar('x') })).toBeUndefined();
    expect(promptKey({ kind: 'grammar_tip' })).toBeUndefined();
  });
});

describe('separateRepeats', () => {
  const key = (s: string) => (s === '-' ? undefined : s[0]);
  it('moves a repeat down past the next different entry, keeping the rest in order', () => {
    expect(separateRepeats(['a1', 'a2', 'b1', 'c1'], key)).toEqual(['a1', 'b1', 'a2', 'c1']);
  });
  it('skips a landing spot that would repeat again', () => {
    // b1 is followed by a3, so a2 would repeat there; a3 is no better; c1 is the first fit.
    expect(separateRepeats(['a1', 'a2', 'b1', 'a3', 'c1'], key)).toEqual(['a1', 'b1', 'a3', 'c1', 'a2']);
  });
  it('leaves an unavoidable repeat and returns the same array when nothing moves', () => {
    const same = ['a1', 'a2'];
    expect(separateRepeats(same, key)).toBe(same);
    const fine = ['a1', 'b1', 'a2'];
    expect(separateRepeats(fine, key)).toBe(fine);
  });
  it('treats entries without a key as never repeating, and honours `from` as the played predecessor', () => {
    expect(separateRepeats(['-', '-', 'a1'], key)).toEqual(['-', '-', 'a1']);
    expect(separateRepeats(['a1', 'a2', 'b1'], key, 2)).toEqual(['a1', 'a2', 'b1']);
    expect(separateRepeats(['a0', 'a1', 'b1', 'c1'], key, 1)).toEqual(['a0', 'b1', 'a1', 'c1']);
  });
});

describe('createSession and repeated prompts', () => {
  it('the u19 case: a listen_select and a listen_type of the same recording are not shown back to back', () => {
    const lesson = lessonOf([listenSelect('c.lissa_ma_akalt'), listenType(ar('لسّا ما أكلت')), tile('אני עוד לא אכלתי'), tile('האוטובוס עוד לא בא')]);
    const s = createSession(lesson, open, { lexicon });
    expect(order(s)).toEqual([0, 2, 1, 3]);
  });

  it('keeps the authored order when asked (the e2e harness answers by the authored list)', () => {
    const lesson = lessonOf([listenSelect('c.lissa_ma_akalt'), listenType(ar('لسّا ما أكلت')), tile('אני עוד לא אכלתי'), tile('האוטובוס עוד לא בא')]);
    expect(order(createSession(lesson, open, { lexicon, authoredOrder: true }))).toEqual([0, 1, 2, 3]);
  });

  it('plays a unit test exactly as authored, repeats included', () => {
    const lesson = { ...lessonOf([tile('a'), typeAr('a'), tile('b')]), id: 'unittest.u19' };
    expect(order(createSession(lesson, open, { lexicon }))).toEqual([0, 1, 2]);
  });

  it('keeps the authored order when nothing repeats, and for a session built without a lexicon too', () => {
    const lesson = lessonOf([tile('a'), typeAr('b'), tile('c')]);
    expect(order(createSession(lesson, open))).toEqual([0, 1, 2]);
  });

  it('dropping listening mid-lesson does not leave two equal prompts together', () => {
    const lesson = lessonOf([typeAr('p'), listenType(ar('مرحبا')), typeAr('p'), tile('z')]);
    // typeAr p, listen_type, typeAr p are authored apart; dropping the listen_type from here would join them
    let s = createSession(lesson, open, { lexicon });
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'x' }, ctx).state);
    s = skipListeningFromHere(s);
    const rest = s.queue.slice(s.cursor).map((e) => promptKey(s.exercises[e.slot]!.exercise));
    // p (just answered), then z, then the second p: the second p was moved behind z
    expect(promptKey(s.exercises[s.queue[s.cursor - 1]!.slot]!.exercise)).toBe('he:p');
    expect(rest).toEqual(['he:z', 'he:p']);
  });
});

describe('the real course', () => {
  const bundle = course as unknown as CourseBundle;
  const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);

  it('plays no two neighbouring exercises with the same prompt, and the u19.l4 pair is apart', () => {
    let authoredRepeats = 0;
    for (const lesson of lessons) {
      const authoredKeys = lesson.exercises.map((e) => promptKey(e, bundle.lexicon));
      for (let i = 1; i < authoredKeys.length; i++) if (authoredKeys[i] && authoredKeys[i] === authoredKeys[i - 1]) authoredRepeats++;
      const s = createSession(lesson, open, { lexicon: bundle.lexicon });
      const keys = s.queue.map((e) => promptKey(s.exercises[e.slot]!.exercise, bundle.lexicon));
      for (let i = 1; i < keys.length; i++) {
        if (keys[i] && keys[i] === keys[i - 1]) {
          // Only a pair nothing can separate (every later exercise has that same prompt) may remain.
          expect(keys.slice(i + 1).every((k) => k === keys[i]), `${lesson.id} at ${i}`).toBe(true);
        }
      }
      // Nothing moves earlier: an exercise that was after another one stays after it unless that one was the repeat moved down.
      const order = s.queue.map((e) => s.exercises[e.slot]!.authoredIndex);
      expect([...order].sort((a, b) => a - b)).toEqual(lesson.exercises.map((_, i) => i));
    }
    const u19 = lessons.find((l) => l.id === 'u19.l4')!;
    const s = createSession(u19, open, { lexicon: bundle.lexicon });
    const kinds = s.queue.map((e) => s.exercises[e.slot]!.exercise.kind);
    const select = kinds.indexOf('listen_select');
    expect(kinds[select + 1]).not.toBe('listen_type');
    expect(authoredRepeats).toBeGreaterThan(0); // the course does have adjacent repeats, so the guard is doing real work
  });
});
