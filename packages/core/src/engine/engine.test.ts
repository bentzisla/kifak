import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  checkAnswer,
  checkpointLesson,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  progress,
  resolveGender,
  skipSpeakingFromHere,
  submit,
  type AnswerContext,
  type SessionState,
} from './index';

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const ctxFor = (g: Gender): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });
const open = { skipSpeaking: false, skipListening: false };

function playPerfect(lesson: Lesson, g: Gender, prefs = open) {
  const ctx = ctxFor(g);
  let s = createSession(lesson, prefs);
  const log: string[] = [];
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
      if (r.result.verdict !== 'correct') log.push(`${lesson.id}[${cur.authoredIndex}] ${cur.exercise.kind}: ${r.result.verdict}`);
      s = r.state;
    }
    s = advance(s);
  }
  return { s, log };
}

describe('real course content (every unit)', () => {
  it('has lessons', () => expect(lessons.length).toBeGreaterThanOrEqual(5));
  for (const g of ['m', 'f'] as const) {
    for (const lesson of lessons) {
      it(`${lesson.id} completes with authored answers (${g})`, () => {
        const { s, log } = playPerfect(lesson, g);
        expect(log).toEqual([]);
        expect(s.queue.length).toBe(lesson.exercises.length);
        const fin = finishSession(s, lesson);
        expect(fin.accuracy).toBe(1);
        expect(fin.xp).toBeGreaterThanOrEqual(15);
        expect(fin.itemGrades.every((x) => x.grade === 'good')).toBe(true);
        expect(fin.newItemsLearned).toEqual(lesson.newItems);
        expect(progress(s)).toBe(1);
      });
    }
  }
});

const find = (kind: Exercise['kind']) => {
  for (const l of lessons) for (const e of l.exercises) if (e.kind === kind) return { l, e };
  throw new Error(kind);
};

describe('session rules', () => {
  const lesson = lessons[1]!;
  const ctx = ctxFor('m');

  it("skipSpeakingFromHere drops the remaining speak exercises from progress and accuracy", () => {
    let s = createSession(lesson, open);
    const speakCount = s.exercises.filter((x) => x.exercise.kind === 'speak' || x.exercise.kind === 'speak_respond').length;
    expect(speakCount).toBeGreaterThan(0);
    const total = s.totalGraded;
    s = skipSpeakingFromHere(s);
    expect(s.totalGraded).toBe(total - speakCount);
    while (!isFinished(s)) {
      const cur = current(s)!;
      expect(['speak', 'speak_respond']).not.toContain(cur.exercise.kind);
      if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
      s = advance(s);
    }
    expect(progress(s)).toBe(1);
    expect(finishSession(s, lesson).accuracy).toBe(1);
  });

  it('wrong answer re-queues at the end, once per wrong attempt', () => {
    let s = createSession(lesson, open);
    const n = s.queue.length;
    while (!isGraded(current(s)!.exercise)) s = advance(s);
    const target = current(s)!;
    let wrongs = 0;
    while (!isFinished(s)) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) {
        const failIt = cur.slot === target.slot && wrongs < 2;
        const ans = failIt ? ({ kind: 'dont_know' } as const) : correctAnswerFor(cur.exercise, ctx);
        const r = submit(s, ans, ctx);
        if (failIt) {
          wrongs++;
          expect(r.result.verdict).toBe('wrong');
          expect(r.state.queue.length).toBe(n + wrongs);
          expect(r.state.queue.at(-1)).toEqual({ slot: target.slot, attempt: wrongs });
          expect(r.state.completedGraded).toBe(s.completedGraded);
        }
        s = r.state;
      }
      s = advance(s);
    }
    expect(wrongs).toBe(2);
    expect(current(s)).toBeUndefined();
    const fin = finishSession(s, lesson);
    expect(fin.accuracy).toBeLessThan(1);
    expect(fin.itemGrades.some((x) => x.grade === 'again')).toBe(true);
    expect(progress(s)).toBe(1);
  });

  it('skipSpeaking removes speak exercises, skipListening removes listen exercises', () => {
    const all = lessons.flatMap((l) => l.exercises);
    expect(all.some((e) => e.kind === 'speak')).toBe(true);
    for (const l of lessons) {
      const quiet = createSession(l, { skipSpeaking: true, skipListening: true });
      const kinds = quiet.exercises.map((x) => x.exercise.kind);
      expect(kinds).not.toContain('speak');
      expect(kinds).not.toContain('speak_respond');
      expect(kinds).not.toContain('listen_select');
      expect(kinds).not.toContain('listen_type');
      expect(kinds).not.toContain('dialogue'); // a dialogue has a speak line or is a narrated story
      const { log } = playPerfect(l, 'f', { skipSpeaking: true, skipListening: true });
      expect(log).toEqual([]);
    }
  });
});

describe('answer rules', () => {
  const m = ctxFor('m');
  const f = ctxFor('f');

  it('typo in a long type_translit answer is almost; short typo is wrong', () => {
    const ex: Exercise = {
      kind: 'type_translit',
      prompt: { ar: 'الحمد لله', heTranslit: 'אִלְחַמְדִלְלַה' },
      answers: ['אלחמדללה'],
    };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'אלחמדללה' }, m).verdict).toBe('correct');
    const almost = checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'אלחמדלה' }, m);
    expect(almost.verdict).toBe('almost');
    expect(almost.diff).toBeDefined();
    const short: Exercise = { ...ex, prompt: { ar: 'لا', heTranslit: 'לַא' }, answers: ['לא'] };
    expect(checkAnswer(short, { kind: 'typed', mode: 'translit', text: 'לב' }, m).verdict).toBe('wrong');
  });

  it('almost counts as first-try correct in accuracy, item grade hard', () => {
    const lesson: Lesson = {
      id: 't.1',
      type: 'intro',
      newItems: [],
      reviewItems: [],
      exercises: [
        {
          kind: 'type_translit',
          prompt: { ar: 'الحمد لله', heTranslit: 'אִלְחַמְדִלְלַה' },
          answers: ['אלחמדללה'],
        },
        { kind: 'read_select', prompt: { ar: 'لا', heTranslit: 'לַא' }, options: ['כן', 'לא'], answer: 1 },
      ],
    };
    let s: SessionState = createSession(lesson, open);
    s = advance(submit(s, { kind: 'typed', mode: 'translit', text: 'אלחמדלה' }, m).state);
    s = advance(submit(s, { kind: 'choice', index: 1 }, m).state);
    const fin = finishSession(s, lesson);
    expect(fin.accuracy).toBe(1);
    expect(fin.xp).toBe(15);
  });

  it('Hebrew transliteration works for type_ar via lexicon heTranslit (and per gender)', () => {
    const ex: Exercise = {
      kind: 'type_ar',
      promptHe: 'אני בסדר, ברוך השם',
      answers: ['منيح، الحمد لله'],
      answersByGender: { m: ['منيح، الحمد لله'], f: ['منيحة، الحمد لله'] },
    };
    const lexicon = {
      x: {
        id: 'x',
        kind: 'chunk',
        text: {
          ar: 'منيح، الحمد لله',
          heTranslit: 'מְנִיח, אִלְחַמְדִלְלַה',
          byGender: {
            m: { ar: 'منيح، الحمد لله', heTranslit: 'מְנִיח, אִלְחַמְדִלְלַה' },
            f: { ar: 'منيحة، الحمد لله', heTranslit: 'מְנִיחַה, אִלְחַמְדִלְלַה' },
          },
        },
        he: ['x'],
        audio: [],
        introducedIn: 'u01.l1',
        reviewStatus: 'draft',
      },
    } as const;
    const cm = { addressGender: 'm' as const, lexicon: lexicon as never };
    const cf = { addressGender: 'f' as const, lexicon: lexicon as never };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'מניח, אלחמדללה' }, cm).verdict).toBe('correct');
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'מניחה, אלחמדללה' }, cf).verdict).toBe('correct');
    expect(checkAnswer(ex, { kind: 'typed', mode: 'ar', text: 'منيحة الحمد لله' }, cf).verdict).toBe('correct');
    expect(checkAnswer(ex, { kind: 'typed', mode: 'ar', text: 'لا' }, cm).verdict).toBe('wrong');
    // answersTranslit overrides lexicon
    const ex2: Exercise = { ...ex, answersTranslit: ['בלה בלה בלה'] };
    expect(checkAnswer(ex2, { kind: 'typed', mode: 'translit', text: 'מניח, אלחמדללה' }, cm).verdict).toBe('wrong');
  });

  it('tile_build accepts alsoAccept variants (question without the name) and still rejects other orders', () => {
    const ex = {
      kind: 'tile_build',
      promptHe: 'x',
      answer: { ar: 'من وين إنتَ يا كريم؟', heTranslit: 'מִן וֵין אִנְתַ יַא כַּרִים?' },
      alsoAccept: [{ ar: 'من وين إنتَ؟', heTranslit: 'מִן וֵין אִנְתַ?' }],
      distractors: ['أنا'],
    } as Exercise;
    const ctx = ctxFor('m');
    const v = (tiles: string[]) => checkAnswer(ex, { kind: 'tiles', tiles }, ctx).verdict;
    expect(v(['من', 'وين', 'إنتَ', 'يا', 'كريم'])).toBe('correct');
    expect(v(['من', 'وين', 'إنتَ'])).toBe('correct');
    expect(v(['وين', 'من', 'إنتَ'])).toBe('wrong');
  });
  it('speak: self ok is always correct; stt scored', () => {
    const { e } = find('speak');
    expect(checkAnswer(e, { kind: 'self', ok: true }, f).verdict).toBe('correct');
    expect(checkAnswer(e, { kind: 'stt', transcript: 'xyz' }, f).verdict).toBe('wrong');
    expect(() => checkAnswer({ kind: 'intro_card', item: 'x' }, { kind: 'self', ok: true }, f)).toThrow();
  });

  it('resolveGender picks the variant and drops byGender', () => {
    const t = { ar: 'a / b', heTranslit: 'x', byGender: { f: { ar: 'b', heTranslit: 'y' } } };
    expect(resolveGender(t, 'f')).toEqual({ ar: 'b', heTranslit: 'y' });
    expect(resolveGender(t, 'm')).toEqual({ ar: 'a / b', heTranslit: 'x' });
  });

  it('dialogue: one wrong user line makes the whole exercise wrong and reports per-line results', () => {
    const { e } = find('dialogue');
    const good = correctAnswerFor(e, m);
    if (good.kind !== 'dialogue') throw new Error('shape');
    const bad = { ...good, lines: good.lines.map(() => ({ kind: 'dont_know' as const })) };
    const r = checkAnswer(e, bad, m);
    expect(r.verdict).toBe('wrong');
    expect(r.lines?.length).toBe(good.lines.length);
    expect(checkAnswer(e, good, m).verdict).toBe('correct');
  });
});

describe('checkpointLesson', () => {
  const withCp = bundle.units.filter((u) => u.checkpoint);
  it('exists for u01-u04', () => {
    expect(withCp.length).toBeGreaterThanOrEqual(4);
  });
  it('is undefined without a checkpoint', () => {
    expect(checkpointLesson({ id: 'x', newItems: [] })).toBeUndefined();
  });
  for (const g of ['m', 'f'] as const) {
    for (const unit of withCp) {
      it(`${unit.id} checkpoint completes with authored answers (${g})`, () => {
        const l = checkpointLesson(unit)!;
        expect(l.id).toBe(`checkpoint.${unit.id}`);
        expect(l.exercises.length).toBe(1);
        const { s, log } = playPerfect(l, g);
        expect(log).toEqual([]);
        expect(finishSession(s, l).accuracy).toBe(1);
      });
    }
  }
});
