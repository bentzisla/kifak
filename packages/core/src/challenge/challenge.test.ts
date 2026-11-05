import { describe, expect, it } from 'vitest';
import { Exercise, type CourseBundle, type Gender } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkAnswer, correctAnswerFor, isGraded } from '../engine';
import { newCard } from '../srs';
import {
  CHALLENGE_WINDOW_SIZE,
  EASE_MIN_SAMPLES,
  ESCALATE_MIN_SAMPLES,
  SELF_GRADED_WEIGHT,
  SKILLS,
  TRANSLIT_FADE_STABILITY_DAYS,
  emptyChallengeState,
  isLongAnswer,
  levelsOf,
  recordOutcome,
  shouldHideTranslit,
  translitStartsHidden,
  skillOf,
  transformExercise,
  type ChallengeLevel,
  type ChallengeState,
  type Skill,
} from './index';

const bundle = course as unknown as CourseBundle;
const exercises: Exercise[] = bundle.units.flatMap((u) => u.lessonsData.flatMap((l) => l.exercises));
const ctxFor = (addressGender: Gender) => ({ addressGender, lexicon: bundle.lexicon });
const tctx = { lexicon: bundle.lexicon };

const uniform = (level: ChallengeLevel): Record<Skill, ChallengeLevel> => ({
  recognition: level,
  production: level,
  listening: level,
  speaking: level,
});
const only = (skill: Skill, level: ChallengeLevel): Record<Skill, ChallengeLevel> => ({ ...uniform(0), [skill]: level });
const LEVELS: ChallengeLevel[] = [0, 1, 2, 3];

const ofKind = <K extends Exercise['kind']>(kind: K) =>
  exercises.filter((e): e is Extract<Exercise, { kind: K }> => e.kind === kind);

// ---- skills ------------------------------------------------------------------------------------

describe('skillOf', () => {
  it('maps every exercise kind', () => {
    const expected: Record<Exercise['kind'], Skill | undefined> = {
      read_select: 'recognition',
      translate_select: 'recognition',
      match_pairs: 'recognition',
      what_would_you_say: 'recognition',
      fill_gap: 'recognition',
      tile_build_he: 'recognition',
      tile_build: 'production',
      type_ar: 'production',
      type_translit: 'production',
      listen_select: 'listening',
      listen_type: 'listening',
      speak: 'speaking',
      say_he_to_ar: 'speaking',
      speak_respond: 'speaking',
      intro_card: undefined,
      grammar_tip: undefined,
      tip_card: undefined,
      dialogue: undefined,
      story: undefined,
    };
    for (const [kind, skill] of Object.entries(expected)) expect(skillOf(kind as Exercise['kind'])).toBe(skill);
  });

  it('is undefined exactly for the ungraded kinds, dialogue and story', () => {
    const kinds = new Set(exercises.map((e) => e.kind));
    for (const kind of kinds) expect(skillOf(kind) === undefined).toBe(['intro_card', 'grammar_tip', 'tip_card', 'dialogue', 'story'].includes(kind));
  });
});

// ---- controller --------------------------------------------------------------------------------

function feed(state: ChallengeState, skill: Skill, outcomes: boolean[], opts?: Parameters<typeof recordOutcome>[3]): ChallengeState {
  return outcomes.reduce((s, ok) => recordOutcome(s, skill, ok, opts), state);
}
const times = (n: number, ok: boolean): boolean[] => Array.from({ length: n }, () => ok);
const at = (skill: Skill, level: ChallengeLevel, window: ChallengeState[Skill]['window'] = []): ChallengeState => ({
  ...emptyChallengeState(),
  [skill]: { level, window },
});

describe('challenge controller', () => {
  it('starts at level 0 with empty windows', () => {
    const s = emptyChallengeState();
    expect(levelsOf(s)).toEqual(uniform(0));
    for (const skill of SKILLS) expect(s[skill].window).toEqual([]);
  });

  it('escalates after 12 correct first tries, and not at 11', () => {
    expect(ESCALATE_MIN_SAMPLES).toBe(12);
    const at11 = feed(emptyChallengeState(), 'recognition', times(11, true));
    expect(at11.recognition.level).toBe(0);
    expect(at11.recognition.window).toHaveLength(11);
    const at12 = recordOutcome(at11, 'recognition', true);
    expect(at12.recognition.level).toBe(1);
  });

  it('clears the window on a change, and only on a change', () => {
    const up = feed(emptyChallengeState(), 'production', times(12, true));
    expect(up.production).toEqual({ level: 1, window: [] });
    const down = feed(at('production', 2), 'production', times(8, false));
    expect(down.production).toEqual({ level: 1, window: [] });
    const held = feed(emptyChallengeState(), 'production', times(5, true));
    expect(held.production.window).toHaveLength(5);
  });

  it('needs more than 0.90, so exactly 0.90 does not escalate', () => {
    // 3 misses first, then hits: accuracy is 27/30 = 0.9 on the 30th sample and below that before.
    const s = feed(emptyChallengeState(), 'listening', [...times(3, false), ...times(27, true)]);
    expect(s.listening.level).toBe(0);
    expect(s.listening.window).toHaveLength(30);
  });

  it('keeps climbing one level per 12 correct and clamps at 3', () => {
    let s = emptyChallengeState();
    for (const expected of [1, 2, 3]) {
      s = feed(s, 'recognition', times(12, true));
      expect(s.recognition.level).toBe(expected);
    }
    const clamped = feed(s, 'recognition', times(20, true));
    expect(clamped.recognition.level).toBe(3);
    // No change happened, so the window was not cleared; it only rolls.
    expect(clamped.recognition.window).toHaveLength(20);
  });

  it('eases after 8 samples below 0.65, and not at 7', () => {
    expect(EASE_MIN_SAMPLES).toBe(8);
    const miss7 = feed(at('speaking', 2), 'speaking', times(7, false));
    expect(miss7.speaking.level).toBe(2);
    const miss8 = recordOutcome(miss7, 'speaking', false);
    expect(miss8.speaking).toEqual({ level: 1, window: [] });
  });

  it('does not ease at 0.65 or above', () => {
    // 6 of 8 is 0.75 and holds; 5 of 8 is 0.625 and eases.
    expect(feed(at('speaking', 2), 'speaking', [...times(6, true), ...times(2, false)]).speaking.level).toBe(2);
    expect(feed(at('speaking', 2), 'speaking', [...times(5, true), ...times(3, false)]).speaking.level).toBe(1);
  });

  it('never goes below level 0 and keeps the window there', () => {
    const s = feed(emptyChallengeState(), 'recognition', times(10, false));
    expect(s.recognition.level).toBe(0);
    expect(s.recognition.window).toHaveLength(10);
  });

  it('keeps only the last 30 samples', () => {
    expect(CHALLENGE_WINDOW_SIZE).toBe(30);
    // 4 of 5 correct is 0.8: inside the target band, so the level never moves.
    const pattern = [true, true, true, true, false];
    const s = feed(emptyChallengeState(), 'production', Array.from({ length: 40 }, (_, i) => pattern[i % 5]!));
    expect(s.production.level).toBe(0);
    expect(s.production.window).toHaveLength(30);
    // The window holds samples 11..40 (indices 10..39).
    expect(s.production.window.map((x) => x.ok)).toEqual(Array.from({ length: 30 }, (_, i) => pattern[(i + 10) % 5]!));
  });

  it('tracks each skill on its own', () => {
    const s = feed(emptyChallengeState(), 'listening', times(12, true));
    expect(levelsOf(s)).toEqual({ ...uniform(0), listening: 1 });
    expect(s.recognition.window).toEqual([]);
  });

  it('gentle mode is always level 0', () => {
    const s = feed(emptyChallengeState(), 'recognition', times(30, true), { mode: 'gentle' });
    expect(s.recognition.level).toBe(0);
    const pinned = recordOutcome(at('recognition', 2), 'recognition', true, { mode: 'gentle' });
    expect(pinned.recognition.level).toBe(0);
    // Back to adaptive: the collected evidence counts again.
    expect(recordOutcome(s, 'recognition', true).recognition.level).toBe(1);
  });

  it('weights self-graded speaking at half', () => {
    expect(SELF_GRADED_WEIGHT).toBe(0.5);
    const half = { weight: SELF_GRADED_WEIGHT };
    // 6 hits at 0.5 and 2 misses at 1: 3 / 5 = 0.6 eases, although 6 of 8 = 0.75 unweighted would not.
    let s = at('speaking', 1);
    for (let i = 0; i < 6; i++) s = recordOutcome(s, 'speaking', true, half);
    s = recordOutcome(s, 'speaking', false);
    expect(s.speaking.level).toBe(1);
    s = recordOutcome(s, 'speaking', false);
    expect(s.speaking.level).toBe(0);
    // 5 hits at 1 and 3 misses at 0.5: 5 / 6.5 = 0.77 holds, although 5 of 8 = 0.625 unweighted would ease.
    let t = at('speaking', 1);
    for (let i = 0; i < 5; i++) t = recordOutcome(t, 'speaking', true);
    for (let i = 0; i < 3; i++) t = recordOutcome(t, 'speaking', false, half);
    expect(t.speaking.level).toBe(1);
    expect(t.speaking.window).toHaveLength(8);
  });

  it('ignores a weight that is not a positive number', () => {
    const s = at('speaking', 1);
    for (const weight of [0, -1, Number.NaN, Infinity]) expect(recordOutcome(s, 'speaking', true, { weight })).toBe(s);
  });

  it('does not mutate the state it is given', () => {
    const s = feed(emptyChallengeState(), 'recognition', times(11, true));
    const snapshot = JSON.stringify(s);
    const next = recordOutcome(s, 'recognition', true);
    expect(JSON.stringify(s)).toBe(snapshot);
    expect(next).not.toBe(s);
    expect(next.production).toBe(s.production);
  });
});

// ---- translit fade -----------------------------------------------------------------------------

describe('shouldHideTranslit', () => {
  const card = newCard(new Date('2026-10-05T08:00:00Z'));
  const withStability = (stability: number) => ({ ...card, stability });

  it('hides only in auto mode for a well-known item', () => {
    expect(TRANSLIT_FADE_STABILITY_DAYS).toBe(21);
    expect(shouldHideTranslit(withStability(21), null)).toBe(true);
    expect(shouldHideTranslit(withStability(120), null)).toBe(true);
  });
  it('keeps it below 21 days, for a new card and for an item without a card', () => {
    expect(shouldHideTranslit(withStability(20.99), null)).toBe(false);
    expect(shouldHideTranslit(card, null)).toBe(false);
    expect(shouldHideTranslit(undefined, null)).toBe(false);
  });
  it('an explicit setting always wins', () => {
    expect(shouldHideTranslit(withStability(300), true)).toBe(false);
    expect(shouldHideTranslit(withStability(300), false)).toBe(false);
    expect(shouldHideTranslit(undefined, false)).toBe(false);
  });
});

// ---- transforms --------------------------------------------------------------------------------

describe('transformExercise on the whole course', () => {
  const sanity = exercises.length;
  it('loads a real course', () => {
    expect(sanity).toBeGreaterThan(1000);
  });

  it('level 0 everywhere is the identity', () => {
    for (const ex of exercises) {
      const r = transformExercise(ex, uniform(0), tctx);
      expect(r.exercise).toBe(ex);
      expect(r.ui.hideSlowAudio).toBe(false);
    }
  });

  for (const level of LEVELS) {
    it(`every transformed exercise parses and accepts its own correct answer at level ${level}`, () => {
      const levels = uniform(level);
      let transformed = 0;
      for (const ex of exercises) {
        const { exercise } = transformExercise(ex, levels, tctx);
        const parsed = Exercise.safeParse(exercise);
        expect(parsed.success, `${ex.kind} did not parse after the transform`).toBe(true);
        if (exercise !== ex) transformed++;
        if (!isGraded(exercise)) continue;
        // An unchanged exercise behaves as at level 0, so it is only checked there.
        if (exercise === ex && level > 0) continue;
        for (const g of ['m', 'f'] as const) {
          const ctx = ctxFor(g);
          const verdict = checkAnswer(exercise, correctAnswerFor(exercise, ctx), ctx).verdict;
          expect(verdict, `${exercise.kind} (${g}) ${JSON.stringify(exercise).slice(0, 200)}`).toBe('correct');
        }
      }
      if (level === 0) expect(transformed).toBe(0);
      else expect(transformed).toBeGreaterThan(0);
    });
  }

  it('also holds when only one skill is raised', () => {
    for (const skill of SKILLS) {
      for (const level of [1, 2, 3] as const) {
        for (const ex of exercises) {
          const { exercise } = transformExercise(ex, only(skill, level), tctx);
          if (exercise === ex || !isGraded(exercise)) continue;
          expect(Exercise.safeParse(exercise).success).toBe(true);
          for (const g of ['m', 'f'] as const) {
            const ctx = ctxFor(g);
            expect(checkAnswer(exercise, correctAnswerFor(exercise, ctx), ctx).verdict).toBe('correct');
          }
        }
      }
    }
  });

  it('is deterministic and does not mutate its input', () => {
    for (const ex of exercises) {
      const before = JSON.stringify(ex);
      const a = transformExercise(ex, uniform(3), tctx);
      const b = transformExercise(ex, uniform(3), tctx);
      expect(JSON.stringify(a)).toBe(JSON.stringify(b));
      expect(JSON.stringify(ex)).toBe(before);
    }
  });

  it('only changes kinds on the whitelist', () => {
    const allowed: Record<string, string[]> = {
      translate_select: ['translate_select', 'type_ar'],
      listen_select: ['listen_select', 'listen_type'],
      tile_build: ['tile_build', 'type_ar'],
    };
    for (const ex of exercises) {
      const out = transformExercise(ex, uniform(3), tctx).exercise;
      if (allowed[ex.kind]) expect(allowed[ex.kind]).toContain(out.kind);
      else expect(out).toBe(ex);
    }
  });
});

describe('transformExercise spot checks', () => {
  it('turns translate_select into type_ar from recognition level 1 only', () => {
    // The course no longer has a gendered "how are you" option (the addressee is named in the prompt), so the
    // case where the two forms differ only by a vowel sign is built here.
    const parsed = Exercise.parse({
      kind: 'translate_select',
      promptHe: 'מה שלומך?',
      options: [
        {
          ar: 'كيفك؟',
          heTranslit: 'כִּיפַכּ / כִּיפִכּ',
          byGender: { m: { ar: 'كيفَك؟', heTranslit: 'כִּיפַכּ' }, f: { ar: 'كيفِك؟', heTranslit: 'כִּיפִכּ' } },
        },
        { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' },
        { ar: 'لأ', heTranslit: 'לַאא' },
        { ar: 'أهلين', heTranslit: 'אַהְלֵין' },
      ],
      answer: 0,
    });
    if (parsed.kind !== 'translate_select') throw new Error('expected translate_select');
    const ex = parsed;
    expect(transformExercise(ex, only('recognition', 0), tctx).exercise).toBe(ex);
    for (const skill of ['production', 'listening', 'speaking'] as const) {
      expect(transformExercise(ex, only(skill, 3), tctx).exercise).toBe(ex);
    }
    const out = transformExercise(ex, only('recognition', 1), tctx).exercise;
    if (out.kind !== 'type_ar') throw new Error(`expected type_ar, got ${out.kind}`);
    expect(out.promptHe).toBe(ex.promptHe);
    expect(out.answers).toEqual(['كيفك؟']);
    // The correct option is gendered: each gender is asked for its own form, and both transliterations are accepted.
    expect(out.answersByGender).toEqual({ m: ['كيفَك؟'], f: ['كيفِك؟'] });
    expect(out.answersTranslit).toEqual(['כִּיפַכּ', 'כִּיפִכּ']);
    for (const g of ['m', 'f'] as const) {
      const ctx = ctxFor(g);
      expect(correctAnswerFor(out, ctx)).toMatchObject({ kind: 'typed', mode: 'ar', text: g === 'm' ? 'كيفَك؟' : 'كيفِك؟' });
      for (const text of out.answersTranslit!) {
        expect(checkAnswer(out, { kind: 'typed', mode: 'translit', text }, ctx).verdict).toBe('correct');
      }
      // A distractor option is not accepted.
      expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'مرحبا' }, ctx).verdict).toBe('wrong');
    }
  });

  it('keeps explainHe on a transformed translate_select', () => {
    const ex = ofKind('translate_select').find((e) => e.explainHe !== undefined)!;
    const out = transformExercise(ex, only('recognition', 1), tctx).exercise;
    expect(out.kind).toBe('type_ar');
    expect(out.explainHe).toBe(ex.explainHe);
  });

  it('asks each gender for its own form when the correct option is "m / f" with byGender', () => {
    const ex = ofKind('translate_select').find((e) => e.promptHe === 'אני מורה')!;
    const out = transformExercise(ex, only('recognition', 1), tctx).exercise;
    if (out.kind !== 'type_ar') throw new Error('expected type_ar');
    expect(out.answers).toEqual(['أنا معلّم', 'أنا معلّمة']);
    expect(out.answersByGender).toEqual({ m: ['أنا معلّم'], f: ['أنا معلّمة'] });
    expect(out.answersTranslit).toEqual(['אַנַא מְעַלֵּם', 'אַנַא מְעַלֵּמֶה']);
    expect(correctAnswerFor(out, ctxFor('m'))).toMatchObject({ text: 'أنا معلّم' });
    expect(correctAnswerFor(out, ctxFor('f'))).toMatchObject({ text: 'أنا معلّمة' });
    expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'أنا معلّمة' }, ctxFor('f')).verdict).toBe('correct');
    expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'أنا معلّم' }, ctxFor('f')).verdict).not.toBe('correct');
  });

  it('splits non-gendered alternatives authored in one string into separate accepted answers', () => {
    const ex = ofKind('listen_select').find((e) => e.prompt === 'c.shu_hada')!;
    expect(bundle.lexicon['c.shu_hada']!.text.ar).toBe('شو هاد؟ / شو هاي؟');
    const out = transformExercise(ex, only('listening', 1), tctx).exercise;
    if (out.kind !== 'listen_type') throw new Error('expected listen_type');
    expect(out.answers).toEqual(['شو هاد؟', 'شو هاي؟']);
    expect(out.answersTranslit).toEqual(['שוּ הַאד?', 'שוּ הַאי?']);
    for (const g of ['m', 'f'] as const) {
      for (const text of out.answers) {
        expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text }, ctxFor(g)).verdict).toBe('correct');
      }
    }
  });

  it('turns every tile_build of the course into type_ar at production 2, except a long answer (it keeps its tiles)', () => {
    for (const ex of ofKind('tile_build')) {
      const long = isLongAnswer([ex.answer, ...(ex.alsoAccept ?? [])], bundle.lexicon);
      expect(transformExercise(ex, only('production', 2), tctx).exercise.kind).toBe(long ? 'tile_build' : 'type_ar');
    }
  });

  it('turns every translate_select of the course into type_ar at recognition 1, except a long answer (it stays a choice)', () => {
    for (const ex of ofKind('translate_select')) {
      const long = isLongAnswer([ex.options[ex.answer]!], bundle.lexicon);
      expect(transformExercise(ex, only('recognition', 1), tctx).exercise.kind).toBe(long ? 'translate_select' : 'type_ar');
    }
  });

  it('turns listen_select with an item prompt into listen_type from listening level 1', () => {
    const ex = ofKind('listen_select').find((e) => e.prompt === 'c.marhaba')!;
    expect(transformExercise(ex, only('listening', 0), tctx).exercise).toBe(ex);
    const out = transformExercise(ex, only('listening', 1), tctx).exercise;
    if (out.kind !== 'listen_type') throw new Error(`expected listen_type, got ${out.kind}`);
    expect(out.audio).toBe('c.marhaba');
    expect(out.answers).toEqual([bundle.lexicon['c.marhaba']!.text.ar]);
    expect(out.answersTranslit).toEqual([bundle.lexicon['c.marhaba']!.text.heTranslit]);
  });

  it('accepts both gender forms when dictating a gendered item, including an inline prompt', () => {
    const ex = ofKind('listen_select').find((e) => e.prompt === 'c.allah_ysalmak')!;
    const out = transformExercise(ex, only('listening', 1), tctx).exercise;
    if (out.kind !== 'listen_type') throw new Error('expected listen_type');
    expect(out.answersTranslit).toEqual(['אַלְלַה יְסַלְמַכּ', 'אַלְלַה יְסַלְמִכּ']);
    for (const g of ['m', 'f'] as const) {
      for (const text of ['الله يسلمَك', 'الله يسلمِك']) {
        expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text }, ctxFor(g)).verdict).toBe('correct');
      }
    }
    const inline = ofKind('listen_select').find((e) => typeof e.prompt !== 'string')!;
    const out2 = transformExercise(inline, only('listening', 1), tctx).exercise;
    if (out2.kind !== 'listen_type') throw new Error('expected listen_type');
    expect(out2.audio).toEqual(inline.prompt);
  });

  it('leaves a listen_select with a long or blank prompt as a choice', () => {
    const unchanged = ofKind('listen_select').filter((e) => transformExercise(e, only('listening', 1), tctx).exercise === e);
    expect(unchanged.length).toBeGreaterThan(0);
    const arOf = (e: (typeof unchanged)[number]) => (typeof e.prompt === 'string' ? bundle.lexicon[e.prompt]?.text.ar : e.prompt.ar) ?? '';
    for (const e of unchanged) {
      const ar = arOf(e);
      expect(ar.includes('___') || ar.split(/\s+/).length > 6).toBe(true);
    }
    for (const e of ofKind('listen_select')) {
      if (unchanged.includes(e)) continue;
      expect(arOf(e).includes('___')).toBe(false);
    }
  });

  it('halves tile_build distractors from production level 1 and types from level 2', () => {
    const ex = ofKind('tile_build').find((e) => e.distractors.length >= 3 && !e.answer.byGender && !e.alsoAccept)!;
    expect(transformExercise(ex, only('production', 0), tctx).exercise).toBe(ex);

    const one = transformExercise(ex, only('production', 1), tctx).exercise;
    if (one.kind !== 'tile_build') throw new Error('expected tile_build');
    expect(one.distractors).toEqual(ex.distractors.slice(0, Math.ceil(ex.distractors.length / 2)));
    expect(one.answer).toEqual(ex.answer);
    expect(ex.distractors.length).toBeGreaterThanOrEqual(3); // the original is untouched

    const two = transformExercise(ex, only('production', 2), tctx).exercise;
    if (two.kind !== 'type_ar') throw new Error('expected type_ar');
    expect(two.promptHe).toBe(ex.promptHe);
    expect(two.answers).toEqual([ex.answer.ar]);
    expect(two.answersTranslit).toEqual([ex.answer.heTranslit]);
    expect(two.answersByGender).toBeUndefined();
  });

  it('keeps alsoAccept and gender forms when typing a tile_build', () => {
    const withAlso = ofKind('tile_build').find((e) => e.alsoAccept)!;
    const out = transformExercise(withAlso, only('production', 2), tctx).exercise;
    if (out.kind !== 'type_ar') throw new Error('expected type_ar');
    expect(out.answers).toEqual([withAlso.answer.ar, ...withAlso.alsoAccept!.map((t) => t.ar)]);
    for (const text of out.answers) {
      expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text }, ctxFor('m')).verdict).toBe('correct');
    }

    const gendered = ofKind('tile_build').find((e) => e.answer.byGender?.f?.ar === 'منيحة، الحمد لله')!;
    const g = transformExercise(gendered, only('production', 2), tctx).exercise;
    if (g.kind !== 'type_ar') throw new Error('expected type_ar');
    expect(g.answersByGender).toEqual({
      m: ['منيح، الحمد لله', 'أنا منيح، الحمد لله'],
      f: ['منيحة، الحمد لله', 'أنا منيحة، الحمد لله'],
    });
    expect(checkAnswer(g, { kind: 'typed', mode: 'ar', text: 'منيحة، الحمد لله' }, ctxFor('f')).verdict).toBe('correct');
    expect(checkAnswer(g, { kind: 'typed', mode: 'ar', text: 'منيحة، الحمد لله' }, ctxFor('m')).verdict).not.toBe('correct');
  });

  it('hides the slow-audio button only from listening level 3, on listen kinds', () => {
    const select = ofKind('listen_select')[0]!;
    const typed = ofKind('listen_type')[0]!;
    const other = ofKind('tile_build')[0]!;
    for (const level of LEVELS) {
      const expected = level >= 3;
      expect(transformExercise(select, only('listening', level), tctx).ui.hideSlowAudio).toBe(expected);
      expect(transformExercise(typed, only('listening', level), tctx).ui.hideSlowAudio).toBe(expected);
      expect(transformExercise(other, only('listening', level), tctx).ui.hideSlowAudio).toBe(false);
    }
    expect(transformExercise(select, { ...uniform(3), listening: 2 }, tctx).ui.hideSlowAudio).toBe(false);
  });

  it('leaves exercises off the whitelist unchanged at every level', () => {
    for (const kind of ['read_select', 'fill_gap', 'match_pairs', 'speak', 'dialogue', 'type_translit', 'tile_build_he'] as const) {
      const ex = ofKind(kind)[0]!;
      expect(transformExercise(ex, uniform(3), tctx).exercise).toBe(ex);
    }
  });

  it('leaves an exercise unchanged when its answer cannot be derived', () => {
    const base = ofKind('translate_select')[0]!;
    const badIndex = { ...base, answer: 99 };
    expect(transformExercise(badIndex, only('recognition', 3), tctx).exercise).toBe(badIndex);

    const listen = ofKind('listen_select')[0]!;
    const unknownItem = { ...listen, prompt: 'w.does_not_exist' };
    expect(transformExercise(unknownItem, only('listening', 3), tctx).exercise).toBe(unknownItem);

    const blank = { ...listen, prompt: { ar: 'أنا ___ من حيفا', heTranslit: 'אַנַא ___ מִן חֵיפַא' } };
    expect(transformExercise(blank, only('listening', 3), tctx).exercise).toBe(blank);

    const long = { ...listen, prompt: { ar: 'واحد اثنين ثلاثة أربعة خمسة ستة سبعة', heTranslit: 'וַאחֵד' } };
    expect(transformExercise(long, only('listening', 3), tctx).exercise).toBe(long);
  });
});

describe('typed answers may add the subject pronoun of the Hebrew prompt', () => {
  const synth = (promptHe: string, ar: string, heTranslit: string): Exercise =>
    ({
      kind: 'translate_select',
      promptHe,
      options: [{ ar, heTranslit }, { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }],
      answer: 0,
    }) as unknown as Exercise;
  const typed = (ex: Exercise) => {
    const out = transformExercise(ex, only('recognition', 1), tctx).exercise;
    if (out.kind !== 'type_ar') throw new Error('expected type_ar');
    return out;
  };

  it('accepts "انا مش رح اروح" for "אני לא אלך"', () => {
    const out = typed(synth('אני לא אלך', 'مش رح أروح', 'מִשׁ רַח אַרוּח'));
    expect(out.answers).toEqual(['مش رح أروح', 'أنا مش رح أروح']);
    expect(out.answersTranslit).toContain('אַנַא מִשׁ רַח אַרוּח');
    expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'انا مش رح اروح' }, ctxFor('m')).verdict).toBe('correct');
    expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'مش رح أروح' }, ctxFor('m')).verdict).toBe('correct');
    expect(checkAnswer(out, { kind: 'typed', mode: 'ar', text: 'هو مش رح أروح' }, ctxFor('m')).verdict).toBe('wrong');
  });

  it('does not double a pronoun the answer already has, and ignores prompts without one', () => {
    expect(typed(synth('אני מורה', 'أنا معلّم', 'אַנַא מְעַלֵּם')).answers).toEqual(['أنا معلّم']);
    expect(typed(synth('לא אלך', 'مش رح أروح', 'מִשׁ רַח אַרוּח')).answers).toEqual(['مش رح أروح']);
  });

  it('reads the pronoun inside gender markup and uses Levantine forms only', () => {
    const out = typed(synth('{אתה|את} לא הולך', 'مش رايح', 'מִשׁ רַאיִח'));
    expect(out.answers).toEqual(['مش رايح', 'إنتَ مش رايح']);
    expect(typed(synth('אנחנו הולכים', 'رايحين', 'רַאיחִין')).answers).toEqual(['رايحين', 'إحنا رايحين']);
    expect(typed(synth('אתם הולכים', 'رايحين', 'רַאיחִין')).answers).toEqual(['رايحين', 'إنتو رايحين']);
  });
});

describe('translitStartsHidden (audit PED-03, D1)', () => {
  const auto = (section: number, singleItem: boolean, itemStability?: number) =>
    translitStartsHidden({ globalPref: null, section, singleItem, itemStability });

  it('a new or weak item keeps its transliteration in every section, a known one fades in every section', () => {
    for (const section of [1, 2, 3, 4]) {
      expect(auto(section, true, undefined)).toBe(false);
      expect(auto(section, true, 20.9)).toBe(false);
      expect(auto(section, true, 21)).toBe(true);
    }
  });

  it('a sentence shows it in sections 0-2 and starts behind the reveal from section 3', () => {
    expect(auto(0, false)).toBe(false);
    expect(auto(2, false)).toBe(false);
    expect(auto(3, false)).toBe(true);
    expect(auto(4, false)).toBe(true);
  });

  it('an explicit setting always wins', () => {
    for (const globalPref of [true, false]) {
      expect(translitStartsHidden({ globalPref, section: 4, singleItem: false, itemStability: undefined })).toBe(false);
      expect(translitStartsHidden({ globalPref, section: 1, singleItem: true, itemStability: 300 })).toBe(false);
    }
  });
});
