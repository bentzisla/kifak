import { describe, expect, it } from 'vitest';
import type { ArText, CourseBundle, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkAnswer, correctAnswerFor, createSession, skipSpeakingFromHere } from '../engine';
import { itemsForArabic } from '../engine/answers';
import { constituentMatches } from '../engine/constituents';
import type { ChallengeLevel } from './controller';
import type { Skill } from './skills';
import { newItemsIn, newWordIds, transformExercise, transformLesson } from './transforms';

/*
 * Ben, 2026-11-27: in the lesson that introduces a word, the learner picks it before typing or saying it from memory.
 * The validator checks the authored lessons; the challenge transforms must not break it at run time (Ben's report on
 * u21.l12, 2026-12-19: the lesson's only listen_select of واطي was played as a dictation). Since 2026-12-27 a new word is
 * not typed at all in its own lesson, neither by a transform nor where the lesson authors typing (`NewWordTyping`).
 */

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const top = { recognition: 3, production: 3, listening: 3, speaking: 3 } as Record<Skill, ChallengeLevel>;
const open = { skipSpeaking: false, skipListening: false };
const ar = (text: string): ArText => ({ ar: text, heTranslit: text });

function word(id: string, text: string, he: string): LexiconItem {
  return { id, kind: 'word', text: ar(text), he: [he], audio: [], introducedIn: 't.l1', reviewStatus: 'draft' };
}

const lex: Record<string, LexiconItem> = Object.fromEntries(
  [word('w.waati', 'واطي', 'נמוך'), word('w.taweel', 'طويل', 'גבוה'), word('w.baas', 'باص', 'אוטובוס'), word('w.malyaan', 'مليان', 'מלא')].map((i) => [i.id, i]),
);

const listenItem = (id: string): Exercise => ({ kind: 'listen_select', prompt: id, options: ['נמוך', 'גבוה', 'מלא'], answer: 0 });

describe('transformLesson: a new word is picked, not typed', () => {
  it('keeps every listen_select of a new word a choice', () => {
    const exercises: Exercise[] = [{ kind: 'intro_card', item: 'w.waati' }, listenItem('w.waati'), listenItem('w.waati')];
    const out = transformLesson(exercises, top, { lexicon: lex, newItems: ['w.waati'] });
    expect(out.map((r) => r.exercise.kind)).toEqual(['intro_card', 'listen_select', 'listen_select']);
  });

  it('a word picked in a match stays a choice after it too (Ben, 2026-12-27)', () => {
    const exercises: Exercise[] = [
      { kind: 'match_pairs', pairs: [{ ar: ar('واطي'), he: 'נמוך' }, { ar: ar('طويل'), he: 'גבוה' }] },
      { kind: 'translate_select', promptHe: 'נמוך', options: [ar('واطي'), ar('طويل'), ar('مليان')], answer: 0 },
    ];
    const out = transformLesson(exercises, top, { lexicon: lex, newItems: ['w.waati'] });
    expect(out[1]!.exercise.kind).toBe('translate_select');
  });

  it('keeps the tiles of the first tile_build with a new word (they may still be halved)', () => {
    const tiles: Exercise = { kind: 'tile_build', promptHe: 'האוטובוס מלא', answer: ar('الباص مليان'), distractors: ['واطي', 'طويل'] };
    const out = transformLesson([tiles], top, { lexicon: lex, newItems: ['w.malyaan'] });
    expect(out[0]!.exercise.kind).toBe('tile_build');
    expect((out[0]!.exercise as Extract<Exercise, { kind: 'tile_build' }>).distractors).toHaveLength(1);
    // Without the lesson's new items the same exercise is typed at the top level, as before.
    expect(transformLesson([tiles], top, { lexicon: lex }).map((r) => r.exercise.kind)).toEqual(['type_ar']);
  });

  it('a word that is not new in this lesson is transformed as before', () => {
    const out = transformLesson([listenItem('w.waati')], top, { lexicon: lex, newItems: ['w.baas'] });
    expect(out[0]!.exercise.kind).toBe('listen_type');
  });

  it('createSession plays u21.l12 with its first listen_select of واطي as a choice at every challenge level', () => {
    const lesson = bundle.units.flatMap((u) => u.lessonsData).find((l) => l.id === 'u21.l12') as Lesson;
    expect(lesson.exercises[2]).toMatchObject({ kind: 'listen_select', prompt: 'w.waati' });
    const s = createSession(lesson, open, { levels: top, lexicon });
    const slot = s.exercises.find((x) => x.authoredIndex === 2)!;
    expect(slot.exercise.kind).toBe('listen_select');
    expect(slot.originalKind).toBe('listen_select');
  });
});

describe('the whole course at the top challenge level', () => {
  /** The Arabic the learner picks in an exercise, as authored (`textsOf`); a choice turned into typing is not a pick. */
  const RECALL = new Set(['type_ar', 'listen_type']);
  const textsOf = (ex: Exercise): string[] => {
    const f = (t: ArText | undefined) => (t ? [t.ar, t.byGender?.m?.ar, t.byGender?.f?.ar].filter((x): x is string => !!x) : []);
    switch (ex.kind) {
      case 'listen_select':
        return typeof ex.prompt === 'string' ? f(lexicon[ex.prompt]?.text) : f(ex.prompt);
      case 'translate_select':
        return f(ex.options[ex.answer]);
      case 'tile_build':
        return [ex.answer, ...(ex.alsoAccept ?? [])].flatMap(f);
      // Always picks: they only count as having met the word.
      case 'read_select':
      case 'tile_build_he':
        return f(ex.prompt);
      case 'what_would_you_say':
        return f(ex.options[ex.answer]);
      case 'fill_gap':
        return [...f(ex.sentence), ex.options[ex.answer] ?? ''];
      case 'match_pairs':
        return ex.pairs.flatMap((p) => f(p.ar));
      case 'dialogue':
        return ex.lines.filter((l) => l.userTask === 'select' || l.userTask === 'tile_build').flatMap((l) => f(l.text));
      default:
        return [];
    }
  };

  it('no new word or chunk meets the learner first as a dictation or a typed answer made from a choice', () => {
    const misses: string[] = [];
    for (const lesson of bundle.units.flatMap((u) => u.lessonsData) as Lesson[]) {
      const news = new Set(lesson.newItems.filter((id) => lexicon[id]?.kind === 'word' || lexicon[id]?.kind === 'chunk'));
      if (news.size === 0) continue;
      const out = transformLesson(lesson.exercises, top, { lexicon, newItems: lesson.newItems });
      const met = new Set<string>();
      lesson.exercises.forEach((ex, i) => {
        const texts = textsOf(ex);
        const ids = new Set([...itemsForArabic(texts, lexicon), ...texts.flatMap((t) => [...constituentMatches(t, lexicon).keys()])]);
        if (ex.kind === 'listen_select' && typeof ex.prompt === 'string') ids.add(ex.prompt);
        const first = [...ids].filter((id) => news.has(id) && !met.has(id));
        if (first.length > 0 && RECALL.has(out[i]!.exercise.kind)) misses.push(`${lesson.id}#${i} ${first.join(',')}`);
        // Anything the learner picked in a choice that stayed a choice, or in another picking exercise, counts as met.
        if (!RECALL.has(out[i]!.exercise.kind)) ids.forEach((id) => met.add(id));
      });
    }
    expect(misses).toEqual([]);
  });

  it('every listen_select turned into a dictation shows what the audio means', () => {
    for (const lesson of bundle.units.flatMap((u) => u.lessonsData)) {
      for (const ex of lesson.exercises) {
        if (ex.kind !== 'listen_select') continue;
        const out = transformExercise(ex, top, { lexicon }).exercise;
        if (out.kind !== 'listen_type') continue;
        expect(out.meaningHe, `${lesson.id}`).toBe(ex.options[ex.answer]);
      }
    }
  });

  const typed = (ex: Exercise): { texts: string[]; ids: string[] } => {
    // The first answer of each list: a transform also accepts a subject pronoun in front, which nobody is asked to type.
    if (ex.kind === 'type_ar') return { texts: [ex.answers, ...Object.values(ex.answersByGender ?? {})].map((a) => a[0]!), ids: [] };
    if (ex.kind === 'listen_type') return { texts: ex.answers, ids: typeof ex.audio === 'string' ? [ex.audio] : [] };
    if (ex.kind === 'type_translit') return { texts: [ex.prompt.ar], ids: [] };
    if (ex.kind === 'dialogue') return { texts: ex.lines.filter((l) => l.userTask === 'say' && !l.open).map((l) => l.text.ar), ids: [] };
    return { texts: [], ids: [] };
  };
  const lessons = bundle.units.flatMap((u) => [...u.lessonsData, ...(u.extrasData ?? [])]) as Lesson[];

  it.each([
    ['with speaking', { skipSpeaking: false, skipListening: false }],
    ['without speaking', { skipSpeaking: true, skipListening: false }],
    ['without speaking or sound', { skipSpeaking: true, skipListening: true }],
  ])('no lesson has the learner type a word it introduces (%s)', (_name, prefs) => {
    const misses: string[] = [];
    for (const lesson of lessons) {
      const news = newWordIds(lesson.newItems, lexicon);
      const s = createSession(lesson, prefs, { levels: top, lexicon });
      for (const x of s.exercises) {
        // A dialogue's say line is typed only when speaking is off.
        if (x.exercise.kind === 'dialogue' && !prefs.skipSpeaking) continue;
        const { texts, ids } = typed(x.exercise);
        const hit = [...ids.filter((id) => news.has(id)), ...newItemsIn(texts.flatMap((t) => t.split(' / ')), news, lexicon)];
        if (hit.length > 0) misses.push(`${lesson.id}#${x.authoredIndex} ${x.exercise.kind} ${hit.join(',')} ${texts[0]}`);
      }
    }
    expect(misses).toEqual([]);
  });

  it('what replaces the typing is answerable: one right option, no two alike, and the tiles build the answer', () => {
    const bad: string[] = [];
    let replaced = 0;
    for (const lesson of lessons) {
      for (const skipSpeaking of [false, true]) {
        const s = createSession(lesson, { skipSpeaking, skipListening: false }, { lexicon });
        for (const x of s.exercises) {
          const authored = lesson.exercises[x.authoredIndex]!;
          const ex = x.exercise;
          if (ex.kind === authored.kind) continue;
          const at = `${lesson.id}#${x.authoredIndex} ${authored.kind}->${ex.kind}`;
          for (const g of ['m', 'f'] as const) {
            const ctx = { lexicon, addressGender: g };
            if (checkAnswer(ex, correctAnswerFor(ex, ctx), ctx).verdict !== 'correct') bad.push(`${at} the right answer fails (${g})`);
          }
          if (ex.kind === 'listen_select' || ex.kind === 'read_select' || ex.kind === 'translate_select') {
            replaced++;
            const options = ex.options.map((o) => (typeof o === 'string' ? o : o.ar));
            if (options.length < 3 || new Set(options).size !== options.length) bad.push(`${at} ${options.join(' | ')}`);
          }
          if (ex.kind === 'tile_build') {
            replaced++;
            if (ex.distractors.length === 0) bad.push(`${at} no wrong tile`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
    expect(replaced).toBeGreaterThan(100);
  });

  it('"I cannot speak now" mid-lesson does not bring typing of a new word back', () => {
    const misses: string[] = [];
    for (const lesson of lessons) {
      const news = newWordIds(lesson.newItems, lexicon);
      const s = skipSpeakingFromHere(createSession(lesson, open, { levels: top, lexicon }));
      for (const x of s.exercises) {
        const hit = newItemsIn(typed(x.exercise).texts.flatMap((t) => t.split(' / ')), news, lexicon);
        if (hit.length > 0) misses.push(`${lesson.id}#${x.authoredIndex} ${x.exercise.kind} ${hit.join(',')}`);
      }
    }
    expect(misses).toEqual([]);
  });
});
