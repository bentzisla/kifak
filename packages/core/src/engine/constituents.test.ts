import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import {
  advance,
  constituentCredit,
  constituentMatches,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isGraded,
  submit,
  type Answer,
  type AnswerContext,
} from './index';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });

const items: LexiconItem[] = [
  item({ id: 'w.ana', text: ar('أنا') }),
  item({ id: 'w.min', text: ar('من') }),
  item({ id: 'w.talib', text: ar('طالب / طالبة') }),
  item({
    id: 'w.inta',
    text: { ar: 'إنتَ / إنتِ', heTranslit: 'x', byGender: { m: ar('إنتَ'), f: ar('إنتِ') } },
  }),
  item({ id: 'w.shway', text: ar('شوي') }),
  item({ id: 'w.falastin', text: ar('فلسطين'), introducedIn: 'u09.l1' }),
  item({ id: 'c.ma_biddi', kind: 'chunk', text: ar('ما بدّي') }),
  item({ id: 'c.shukran', kind: 'chunk', text: ar('شكرا') }),
  item({ id: 'f.ana_min_X', kind: 'frame', text: ar('أنا من ___') }),
  item({ id: 'f.ana_mood_X', kind: 'frame', text: ar('أنا ___') }),
  item({ id: 'f.X_alhamdulillah', kind: 'frame', text: ar('___، الحمد لله') }),
  item({ id: 'f.biddak_X', kind: 'frame', text: ar('بدّك ___؟') }),
  item({ id: 'g.no_copula', kind: 'grammar', text: ar('أنا طالب') }),
];
const lexicon = Object.fromEntries(items.map((i) => [i.id, i]));
const ctx: AnswerContext = { addressGender: 'm', lexicon };

const typedExercise = (...answers: string[]): Exercise => ({ kind: 'type_ar', promptHe: 'x', answers });
const typed = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });

function lessonOf(exercises: Exercise[], newItems: string[] = []): Lesson {
  return { id: 't.l1', type: 'real_life', newItems, reviewItems: [], exercises } as unknown as Lesson;
}

/** Play one exercise with `answer` as the first attempt (a miss is re-queued and then answered right) and return the grades by item id. */
function gradesOf(exercise: Exercise, answer: Answer, c: AnswerContext = ctx, newItems: string[] = []): Record<string, string> {
  const lesson = lessonOf([exercise], newItems);
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
  s = advance(submit(s, answer, c).state);
  while (current(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, c), c).state;
    s = advance(s);
  }
  return Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]));
}

const credit = (texts: string[], verdict: 'correct' | 'almost' | 'wrong', c: Parameters<typeof constituentCredit>[2] = ctx, skip: string[] = []) =>
  constituentCredit(texts, { verdict }, c, skip);

describe('constituent matching', () => {
  it('finds every known word of a sentence', () => {
    expect([...constituentMatches('أنا طالب', lexicon).keys()].sort()).toEqual(['w.ana', 'w.talib']);
    expect(credit(['أنا طالب'], 'correct')).toEqual({ good: ['w.ana', 'w.talib'], weak: [], wrong: [] });
  });

  it('uses the tokenizer of tap-to-gloss: diacritics, punctuation and word-final spelling are ignored', () => {
    expect(credit(['أَنا، طالِبة.'], 'correct').good).toEqual(['w.ana', 'w.talib']);
    expect(credit(['وين إنتِ؟'], 'correct').good).toEqual(['w.inta']);
    expect(credit(['وين إنتَ'], 'correct').good).toEqual(['w.inta']);
  });

  it('matches a chunk only as contiguous tokens', () => {
    expect([...credit(['أنا ما بدّي شوي'], 'correct').good].sort()).toEqual(['c.ma_biddi', 'w.ana', 'w.shway']);
    expect(credit(['ما أنا بدّي'], 'correct').good).toEqual(['w.ana']);
  });

  it('matches a frame: its ___ stands for one or more tokens', () => {
    const credited = credit(['أنا من فلسطين'], 'correct').good;
    expect(credited).toContain('f.ana_min_X');
    expect(credited).toContain('w.ana');
    expect(credited).toContain('w.min');
    // The wildcard's own tokens are not part of the frame.
    expect([...constituentMatches('أنا من فلسطين', lexicon).get('f.ana_min_X')!].sort()).toEqual([0, 1]);
    // ... and it needs at least one of them.
    expect(credit(['أنا من'], 'correct').good).not.toContain('f.ana_min_X');
    expect(credit(['أنا من فلسطين الكبيرة'], 'correct').good).toContain('f.ana_min_X');
  });

  it('matches a frame with a leading blank only when a token comes before the fixed words', () => {
    expect(credit(['منيح، الحمد لله'], 'correct').good).toContain('f.X_alhamdulillah');
    expect(credit(['الحمد لله'], 'correct').good).not.toContain('f.X_alhamdulillah');
  });

  it('credits a frame or chunk with a single fixed token only through its whole text, never through its tokens', () => {
    // "أنا ___" and "بدّك ___؟" have one fixed token; "شكرا" is a one-token chunk.
    const sentence = credit(['أنا طالب', 'بدّك شوي', 'شكرا يا صديقي'], 'correct').good;
    expect(sentence).toContain('w.ana');
    expect(sentence).not.toContain('f.ana_mood_X');
    expect(sentence).not.toContain('f.biddak_X');
    expect(sentence).not.toContain('c.shukran');
    expect(constituentMatches('أنا من فلسطين', lexicon).has('f.ana_mood_X')).toBe(false);
    // ENG-06: the text "أنا" is the word only; the frame's blank is a token of its own, so "أنا ___" is not its whole text.
    expect(gradesOf({ kind: 'type_ar', promptHe: 'x', answers: ['أنا'] }, typed('أنا'))).toEqual({ 'w.ana': 'good' });
    expect(gradesOf({ kind: 'type_ar', promptHe: 'x', answers: ['شكرا'] }, typed('شكرا'))).toMatchObject({ 'c.shukran': 'good' });
  });

  it('never credits grammar items', () => {
    expect(constituentMatches('أنا طالب', lexicon).has('g.no_copula')).toBe(false);
    expect(credit(['أنا طالب'], 'correct').good).not.toContain('g.no_copula');
  });

  it('does not credit an item the lesson has not introduced', () => {
    const introducedBefore = (id: string) => lexicon[id]?.introducedIn === 'u01.l1';
    expect(credit(['أنا من فلسطين'], 'correct').good).toContain('w.falastin');
    const some = credit(['أنا من فلسطين'], 'correct', { lexicon, introducedBefore });
    expect(some.good).not.toContain('w.falastin');
    expect([...some.good].sort()).toEqual(['f.ana_min_X', 'w.ana', 'w.min']);
    // Not even through a mistake.
    expect(credit(['أنا من فلسطين'], 'wrong', { lexicon, introducedBefore }).weak).not.toContain('w.falastin');
  });

  it('skips the items the whole-text match already graded', () => {
    expect(credit(['أنا طالب'], 'correct', ctx, ['w.ana']).good).toEqual(['w.talib']);
  });
});

describe('constituent credit by verdict', () => {
  it('correct is good, almost is hard', () => {
    expect(credit(['أنا طالب'], 'almost')).toEqual({ good: [], weak: ['w.ana', 'w.talib'], wrong: [] });
  });

  it('wrong without a diff is hard for every constituent, not again', () => {
    expect(credit(['أنا طالب'], 'wrong')).toEqual({ good: [], weak: ['w.ana', 'w.talib'], wrong: [] });
  });

  it('wrong with a diff blames only the diff tokens: again for them, hard for the rest', () => {
    // The learner typed "أنا مو فلسطين": the correct text is "أنا من فلسطين", the diff marks "من".
    const diff = [
      { type: 'same' as const, text: 'أنا ' },
      { type: 'removed' as const, text: 'مو' },
      { type: 'added' as const, text: 'من' },
      { type: 'same' as const, text: ' فلسطين' },
    ];
    const r = constituentCredit(['أنا من فلسطين'], { verdict: 'wrong', diff }, ctx);
    expect(r.wrong.sort()).toEqual(['f.ana_min_X', 'w.min']);
    expect(r.weak.sort()).toEqual(['w.ana', 'w.falastin']);
    expect(r.good).toEqual([]);
  });

  it('a diff that marks no token blames nobody', () => {
    const diff = [{ type: 'same' as const, text: 'أنا طالب' }];
    expect(constituentCredit(['أنا طالب'], { verdict: 'wrong', diff }, ctx)).toEqual({ good: [], weak: ['w.ana', 'w.talib'], wrong: [] });
  });

  it('a diff only changes a wrong verdict', () => {
    const diff = [{ type: 'added' as const, text: 'أنا' }, { type: 'same' as const, text: ' طالب' }];
    expect(constituentCredit(['أنا طالب'], { verdict: 'almost', diff }, ctx)).toEqual({ good: [], weak: ['w.ana', 'w.talib'], wrong: [] });
  });
});

describe('constituent credit in a lesson session', () => {
  it('a correct sentence gives good to every word in it', () => {
    expect(gradesOf(typedExercise('أنا من فلسطين'), typed('أنا من فلسطين'))).toEqual({
      'w.ana': 'good',
      'w.min': 'good',
      'w.falastin': 'good',
      'f.ana_min_X': 'good',
    });
  });

  it('an almost-right sentence gives hard to every word', () => {
    expect(gradesOf(typedExercise('أنا من فلسطين'), typed('أنا من فلسطيم'))).toEqual({
      'w.ana': 'hard',
      'w.min': 'hard',
      'w.falastin': 'hard',
      'f.ana_min_X': 'hard',
    });
  });

  it('a wrong sentence with no diff grades none of its words (decision D10: no evidence either way), never again', () => {
    expect(gradesOf(typedExercise('أنا من فلسطين'), { kind: 'dont_know' })).toEqual({});
  });

  it('a later correct attempt does not erase an earlier miss (the same rule as whole-text items)', () => {
    const lesson = lessonOf([typedExercise('أنا من فلسطين')]);
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    s = advance(submit(s, typed('خطأ'), ctx).state);
    s = advance(submit(s, typed('أنا من فلسطين'), ctx).state);
    // The miss blamed nobody and the retry came after the answer was shown: no grade (decision D10), never good.
    expect(finishSession(s, lesson).itemGrades).toEqual([]);
  });

  it('whole-text matches keep their own rules: wrong is again, and a constituent keeps its credit', () => {
    // "أنا" is w.ana as whole text (never the frame "أنا ___", ENG-06): wrong -> again, as before.
    expect(gradesOf({ kind: 'type_ar', promptHe: 'x', answers: ['أنا'] }, { kind: 'dont_know' })).toMatchObject({
      'w.ana': 'again',
    });
    // "ما بدّي" is the chunk (again) and its own words are not double-graded by constituent credit.
    expect(gradesOf({ kind: 'type_ar', promptHe: 'x', answers: ['ما بدّي'] }, { kind: 'dont_know' })).toEqual({ 'c.ma_biddi': 'again' });
  });

  it('an item inside a sentence that is also whole text elsewhere: again wins over hard', () => {
    const lesson = lessonOf([typedExercise('أنا'), typedExercise('أنا طالب')]);
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    s = advance(submit(s, { kind: 'dont_know' }, ctx).state);
    s = advance(submit(s, typed('أنا طالب'), ctx).state);
    s = advance(submit(s, typed('أنا'), ctx).state); // the re-queued first exercise
    expect(Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]))).toMatchObject({
      'w.ana': 'again',
      'w.talib': 'good',
    });
  });

  it('respects introducedBefore: a later word in a sentence is not graded', () => {
    const introducedBefore = (id: string) => lexicon[id]?.introducedIn === 'u01.l1';
    const g = gradesOf(typedExercise('أنا من فلسطين'), typed('أنا من فلسطين'), { ...ctx, introducedBefore });
    expect(Object.keys(g).sort()).toEqual(['f.ana_min_X', 'w.ana', 'w.min']);
  });

  it('credits each dialogue user line by its own verdict', () => {
    const dialogue: Exercise = {
      kind: 'dialogue',
      lines: [
        { speaker: 'user', text: ar('أنا طالب'), userTask: 'tile_build' },
        { speaker: 'user', text: ar('أنا من فلسطين'), userTask: 'tile_build' },
      ],
    } as unknown as Exercise;
    const g = gradesOf(dialogue, {
      kind: 'dialogue',
      lines: [{ kind: 'tiles', tiles: ['أنا', 'طالب'] }, { kind: 'tiles', tiles: ['من', 'أنا'] }],
    });
    // Line 1 is right; line 2 is wrong with no word blamed. "أنا" was built right in line 1, which the unblamed miss does not
    // undo (decision D10); "من" is only in the missed line, so it is not graded.
    expect(g['w.talib']).toBe('good');
    expect(g['w.ana']).toBe('good');
    expect(g['w.min']).toBeUndefined();
  });

  it('credits a match_pairs pair by whether it was missed', () => {
    const pairs: Exercise = {
      kind: 'match_pairs',
      pairs: [
        { ar: ar('أنا طالب'), he: 'a' },
        { ar: ar('ما بدّي شوي'), he: 'b' },
      ],
    } as unknown as Exercise;
    const g = gradesOf(pairs, { kind: 'pairs', mistakes: 1, missedPairs: [1] });
    // A matched pair is recognition evidence only (ADR 0019 §3): `hard` with `recognitionOnly`. A missed pair blames no word
    // of its sentence, so its items are not graded (decision D10).
    expect(g['w.talib']).toBe('hard');
    expect(g['c.ma_biddi']).toBeUndefined();
    expect(g['w.shway']).toBeUndefined();
  });
});

describe('introduced items', () => {
  const noEvidence = lessonOf([], ['w.shway', 'f.ana_min_X', 'g.no_copula']);

  it('every id in newItems with no in-lesson outcome gets a good grade', () => {
    const grades = finishSession(createSession(noEvidence, { skipSpeaking: false, skipListening: false }), noEvidence).itemGrades;
    expect(grades).toEqual([
      { itemId: 'w.shway', grade: 'good' },
      { itemId: 'f.ana_min_X', grade: 'good' },
      { itemId: 'g.no_copula', grade: 'good' },
    ]);
  });

  it('in-lesson evidence wins over the default, and an item is graded once', () => {
    const g = gradesOf(typedExercise('أنا من فلسطين'), { kind: 'dont_know' }, ctx, ['w.ana', 'w.shway', 'w.shway']);
    expect(g['w.ana']).toBe('good'); // new here; the unblamed miss is no evidence (decision D10)
    expect(g['w.min']).toBeUndefined();
    expect(g['w.shway']).toBe('good');
    const lesson = lessonOf([typedExercise('أنا من فلسطين')], ['w.ana', 'w.shway', 'w.shway']);
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    s = advance(submit(s, typed('أنا من فلسطين'), ctx).state);
    const ids = finishSession(s, lesson).itemGrades.map((x) => x.itemId);
    expect(ids.filter((id) => id === 'w.shway')).toHaveLength(1);
    expect(ids.filter((id) => id === 'w.ana')).toHaveLength(1);
  });

  it('a review or checkpoint (no newItems) adds nothing', () => {
    const lesson = lessonOf([]);
    expect(finishSession(createSession(lesson, { skipSpeaking: false, skipListening: false }), lesson).itemGrades).toEqual([]);
  });

  it('keeps SessionSummary fields', () => {
    const summary = finishSession(createSession(noEvidence, { skipSpeaking: false, skipListening: false }), noEvidence);
    expect(Object.keys(summary).sort()).toEqual(['accuracy', 'firstTryCorrect', 'graded', 'itemGrades', 'longestCorrectRun', 'newItemsLearned', 'xp']);
    expect(summary.newItemsLearned).toEqual(['w.shway', 'f.ana_min_X', 'g.no_copula']);
  });
});

describe('word blame of a wrong typed answer (ADR 0008 §1, decision D2)', () => {
  const sentence = typedExercise('أنا من فلسطين');

  it('a clear single-word mistake: again for that word, no grade for the rest (decision D10)', () => {
    // f.ana_min_X: its fixed words أنا من were typed right; the blank is not the frame's
    expect(gradesOf(sentence, typed('أنا من سوريا'))).toEqual({ 'w.falastin': 'again' });
    // a left-out word is blamed the same way
    expect(gradesOf(sentence, typed('أنا فلسطين'))).toEqual({ 'w.min': 'again', 'f.ana_min_X': 'again' });
  });

  it('a correct word is never punished, whatever is wrong elsewhere', () => {
    const g = gradesOf(typedExercise('أنا طالب من فلسطين'), typed('أنا طالب من لبنان'));
    expect(g['w.falastin']).toBe('again');
    for (const id of ['w.ana', 'w.talib', 'w.min']) expect(g[id], id).toBeUndefined();
  });

  it('unclear blame grades no word (decision D10: no evidence either way)', () => {
    expect(gradesOf(sentence, typed('من أنا فلسطين'))).toEqual({}); // word order
    expect(gradesOf(sentence, typed('هو من لبنان'))).toEqual({}); // most words wrong
    // Two nearest answers: only what both alternatives share is graded by the miss (ENG-02), so فلسطين of the first is not
    // blamed; the retry that typed it came after the answer was shown, so it credits nothing either.
    expect(gradesOf(typedExercise('أنا من فلسطين', 'أنا من سوريا'), typed('أنا من لبنان'))).toEqual({});
    const short = gradesOf(typedExercise('أنا طالب'), typed('أنا معلم')); // too short to tell
    expect([short['w.ana'], short['w.talib']]).toEqual([undefined, undefined]);
  });

  it('a transliterated answer blames the Arabic word in the same place', () => {
    const translit = (text: string): Answer => ({ kind: 'typed', mode: 'translit', text });
    const typeAr: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['أنا من فلسطين'], answersTranslit: ['אַנַא מִן פַלַסְטִין'] };
    expect(gradesOf(typeAr, translit('אנא מן סוריא'))).toEqual({ 'w.falastin': 'again' });
    const typeTranslit: Exercise = {
      kind: 'type_translit',
      prompt: { ar: 'أنا من فلسطين', heTranslit: 'אַנַא מִן פַלַסְטִין' },
      answers: ['אַנַא מִן פַלַסְטִין'],
    } as Exercise;
    expect(gradesOf(typeTranslit, translit('אנא מן סוריא'))).toEqual({ 'w.falastin': 'again' });
    // two Arabic answers of the same length: which one was spelled is not known, so nobody is blamed
    const twoAnswers: Exercise = { ...typeAr, answers: ['أنا من فلسطين', 'إحنا من فلسطين'] } as Exercise;
    expect(gradesOf(twoAnswers, translit('אנא מן סוריא'))['w.falastin']).toBeUndefined();
  });

  it('an item a hint showed (ADR 0020 §5) is never blamed: it is not graded (decision D10)', () => {
    const lesson = lessonOf([sentence]);
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    s = advance(submit(s, typed('أنا من سوريا'), ctx, undefined, { hintedItems: ['w.falastin'] }).state);
    s = advance(submit(s, typed('أنا من فلسطين'), ctx).state);
    const grades = Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]));
    expect(grades['w.falastin']).toBeUndefined();
  });

  it('spoken answers keep their own blame (the words the recognizer missed)', () => {
    const r = constituentCredit(['أنا من فلسطين'], { verdict: 'wrong', missed: { text: 'انا من فلسطين', indices: [2] } }, ctx);
    expect(r.wrong).toEqual(['w.falastin']);
  });
});
