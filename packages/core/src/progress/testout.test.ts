import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import type { ChallengeLevel } from '../challenge/controller';
import { isProductionKind, type Skill } from '../challenge/skills';
import { advance, correctAnswerFor, createSession, current, finishSession, isFinished, isGraded, submit } from '../engine';
import { stepIdOf } from '../sync/stepId';
import { unitIdOfLessonId, type PathStep } from './path';
import {
  TESTOUT_MIN_ACCURACY,
  TESTOUT_MIN_PRODUCTION_SHARE,
  TESTOUT_RUNS,
  UNIT_TEST_LESSON_PREFIX,
  UNIT_TEST_MIN_EXERCISES,
  UNIT_TEST_PASS_SCORE,
  UNIT_TEST_SIZE,
  buildUnitTest,
  lessonRunOf,
  isUnitTestLessonId,
  passesUnitTest,
  productionGradedOf,
  testOutCompletion,
  testOutOffer,
  unitIdOfUnitTest,
  unitTestLessonId,
  type LessonRun,
} from './index';
import { voicedByAsker } from '../engine/say-he-to-ar';
import type { Exercise as PlayedExercise } from '@app/content-schema';

/** As the session plays it: a say_he_to_ar in the asker's gender (`voicedByAsker`). */
const asPlayed = (e: PlayedExercise): PlayedExercise => (e.kind === 'say_he_to_ar' ? voicedByAsker(e) : e);

// ---- a small synthetic course -------------------------------------------------------------------------

const ar = (text: string) => ({ ar: text, heTranslit: text });
const ALL_KINDS: Exercise['kind'][] = [
  'intro_card',
  'grammar_tip',
  'tip_card',
  'listen_select',
  'read_select',
  'translate_select',
  'tile_build',
  'tile_build_he',
  'type_translit',
  'type_ar',
  'listen_type',
  'match_pairs',
  'fill_gap',
  'speak',
  'speak_respond',
  'what_would_you_say',
  'dialogue',
  'story',
];
const PRODUCTION: Exercise['kind'][] = ['tile_build', 'type_ar', 'type_translit', 'listen_type', 'say_he_to_ar'];

const tile = (tag: string): Exercise => ({ kind: 'tile_build', promptHe: tag, answer: ar(tag), distractors: [] });
const typed = (tag: string): Exercise => ({ kind: 'type_ar', promptHe: tag, answers: [tag] });
const dictation = (tag: string): Exercise => ({ kind: 'listen_type', audio: ar(tag), answers: [tag] });
const choose = (tag: string): Exercise => ({ kind: 'translate_select', promptHe: tag, options: [ar(tag), ar('other')], answer: 0 });
const listenPick = (tag: string): Exercise => ({ kind: 'listen_select', prompt: ar(tag), options: [tag, 'x'], answer: 0 });
const PRODUCTION_MAKERS = [tile, typed, dictation];
const RECOGNITION_MAKERS = [choose, listenPick];
/** Kinds a unit test never uses, placed in every synthetic lesson. */
const NOISE: Exercise[] = [
  { kind: 'intro_card', item: 'w.x' },
  { kind: 'grammar_tip' },
  { kind: 'tip_card', titleHe: 't', bodyHe: 'b' },
  { kind: 'speak', target: ar('sp') },
  { kind: 'speak_respond', questionAudio: ar('q'), expected: [ar('e')], promptHe: 'p' },
  { kind: 'dialogue', lines: [{ speaker: 'user', text: ar('d'), userTask: 'speak' }] },
  { kind: 'story', titleHe: 't', sceneHe: 's', lines: [{ speaker: 'a', text: ar('st'), phrases: [{ ar: 'st', he: 'x' }], check: { kind: 'meaning', optionsHe: ['a', 'b', 'c'], answer: 0 } }] },
];

function tagOf(e: Exercise): string {
  switch (e.kind) {
    case 'tile_build':
    case 'type_ar':
    case 'translate_select':
      return e.promptHe;
    case 'listen_type':
      return typeof e.audio === 'string' ? e.audio : e.audio.ar;
    case 'listen_select':
      return typeof e.prompt === 'string' ? e.prompt : e.prompt.ar;
    default:
      return e.kind;
  }
}
/** Lesson id a synthetic exercise came from (`u02.l3#p1` -> `u02.l3`). */
const lessonOfTag = (e: Exercise): string => tagOf(e).split('#')[0]!;

function lessonData(unitId: string, n: number, spec: { prod?: number; rec?: number; type?: Lesson['type'] }): Lesson {
  const id = `${unitId}.l${n}`;
  const prod = Array.from({ length: spec.prod ?? 0 }, (_, i) => PRODUCTION_MAKERS[i % PRODUCTION_MAKERS.length]!(`${id}#p${i}`));
  const rec = Array.from({ length: spec.rec ?? 0 }, (_, i) => RECOGNITION_MAKERS[i % RECOGNITION_MAKERS.length]!(`${id}#r${i}`));
  return { id, type: spec.type ?? 'frame', newItems: [`${id}.a`, `${id}.b`], reviewItems: [], exercises: [...NOISE, ...prod, ...rec] };
}

type UnitSpec = { id: string; lessons: Lesson[]; checkpoint?: boolean; /** Extension lessons (ADR 0035 §3). */ extras?: Lesson[] };

function makeBundle(units: UnitSpec[], extra: { enabled?: Exercise['kind'][]; lexicon?: Record<string, LexiconItem> } = {}): CourseBundle {
  return {
    version: 't',
    course: {
      id: 't',
      titleHe: 't',
      uiLocale: 'he',
      targetLocale: 'ar',
      version: 't',
      enabledExerciseKinds: extra.enabled ?? ALL_KINDS,
      sections: [{ id: 1, titleHe: 's', units: units.map((u) => ({ id: u.id, titleHe: u.id })) }],
    },
    characters: [],
    lexicon: extra.lexicon ?? {},
    units: units.map((u) => ({
      id: u.id,
      section: 1,
      titleHe: u.id,
      goalHe: '',
      frames: [],
      newItems: [],
      lessons: u.lessons.map((l) => l.id),
      ...(u.checkpoint ? { checkpoint: { promptHe: 'p', turns: [], rubricHe: [] } } : {}),
      lessonsData: u.lessons,
      ...(u.extras ? { extras: u.extras.map((l) => l.id.slice(u.id.length + 1)), extrasData: u.extras } : {}),
    })),
  };
}

/** The guided path the way the app's `buildPath` makes it: a checkpoint step after each unit whose data has a checkpoint. */
function pathOf(bundle: CourseBundle): PathStep[] {
  const steps: PathStep[] = [];
  for (const section of bundle.course.sections) {
    for (const cu of section.units) {
      const unit = bundle.units.find((u) => u.id === cu.id);
      if (!unit) continue;
      for (const lesson of unit.lessonsData) steps.push({ kind: 'lesson', lessonId: lesson.id });
      if (unit.checkpoint) steps.push({ kind: 'checkpoint', unitId: unit.id });
    }
  }
  return steps;
}

const done = (...steps: PathStep[]) => new Set(steps.map(stepIdOf));
const lessonStep = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
const lessonIds = (steps: readonly PathStep[]) => steps.map((s) => (s.kind === 'lesson' ? s.lessonId : `checkpoint:${s.unitId}`));

const synthetic = makeBundle([
  // A checkpoint unit: four test-out-able lessons and a story.
  { id: 'u01', checkpoint: true, lessons: [1, 2, 3, 4].map((n) => lessonData('u01', n, { prod: 5, rec: 3 })).concat(lessonData('u01', 5, { prod: 4, rec: 2, type: 'real_life' })) },
  // A unit without a checkpoint: 4 x 4 production and 4 x 3 recognition exercises.
  { id: 'u02', lessons: [1, 2, 3, 4].map((n) => lessonData('u02', n, { prod: 4, rec: 3 })).concat(lessonData('u02', 5, { prod: 4, rec: 2, type: 'real_life' })) },
  // Too small for a unit test: 3 + 3 eligible exercises.
  { id: 'u03', lessons: [lessonData('u03', 1, { prod: 2, rec: 1 }), lessonData('u03', 2, { prod: 2, rec: 1 }), lessonData('u03', 3, { prod: 0, rec: 0 })] },
  // Fewer than 12 production exercises: 6 production + 9 recognition.
  { id: 'u04', lessons: [lessonData('u04', 1, { prod: 2, rec: 2 }), lessonData('u04', 2, { prod: 3, rec: 3 }), lessonData('u04', 3, { prod: 1, rec: 4 })] },
]);
const syntheticSteps = pathOf(synthetic);

const run = (lessonId: string, over: Partial<LessonRun> = {}): LessonRun => ({
  lessonId,
  accuracy: 1,
  graded: 16,
  productionGraded: 8,
  ...over,
});
const offerOf = (runs: LessonRun[], completed: Set<string> = done(lessonStep('u01.l1'), lessonStep('u01.l2')), bundle = synthetic, steps = syntheticSteps) =>
  testOutOffer({ bundle, steps, completed, runs });

// ---- real course ------------------------------------------------------------------------------------

const bundle = course as unknown as CourseBundle;
const realSteps = pathOf(bundle);
const open = { skipSpeaking: false, skipListening: false };
const uniform = (level: ChallengeLevel): Record<Skill, ChallengeLevel> => ({ recognition: level, production: level, listening: level, speaking: level });

function playPerfect(lesson: Lesson, g: Gender, opts?: Parameters<typeof createSession>[2]) {
  const ctx = { addressGender: g, lexicon: bundle.lexicon };
  let s = createSession(lesson, open, opts);
  let answered = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
      expect(r.result.verdict, `${lesson.id} ${cur.exercise.kind}`).toBe('correct');
      s = r.state;
      answered++;
    }
    s = advance(s);
  }
  return { s, answered };
}

// ---- constants, ids, helpers --------------------------------------------------------------------------

describe('test-out constants and ids', () => {
  it('match ADR 0008 §6', () => {
    expect(TESTOUT_MIN_ACCURACY).toBe(0.95);
    expect(TESTOUT_MIN_PRODUCTION_SHARE).toBe(0.5);
    expect(TESTOUT_RUNS).toBe(2);
    expect(UNIT_TEST_SIZE).toBe(12);
    expect(UNIT_TEST_PASS_SCORE).toBe(0.85);
    expect(UNIT_TEST_MIN_EXERCISES).toBe(8);
    expect(UNIT_TEST_LESSON_PREFIX).toBe('unittest.');
  });

  it('recognises and parses unit test lesson ids', () => {
    expect(unitTestLessonId('u12')).toBe('unittest.u12');
    expect(isUnitTestLessonId('unittest.u12')).toBe(true);
    expect(isUnitTestLessonId('u12.l1')).toBe(false);
    expect(isUnitTestLessonId('checkpoint.u12')).toBe(false);
    expect(isUnitTestLessonId('review.2026-10-05')).toBe(false);
    expect(unitIdOfUnitTest('unittest.u12')).toBe('u12');
    expect(unitIdOfUnitTest('unittest.')).toBeUndefined();
    expect(unitIdOfUnitTest('unittest.u12.l1')).toBeUndefined();
    expect(unitIdOfUnitTest('checkpoint.u12')).toBeUndefined();
  });

  it('unitIdOfLessonId returns the unit of a unit test, as for lessons and checkpoints', () => {
    expect(unitIdOfLessonId('unittest.u12')).toBe('u12');
    expect(unitIdOfLessonId('unittest.u03')).toBe('u03');
    expect(unitIdOfLessonId('unittest.')).toBeUndefined();
    expect(unitIdOfLessonId('u12.l1')).toBe('u12');
    expect(unitIdOfLessonId('checkpoint.u12')).toBe('u12');
    expect(unitIdOfLessonId('review.2026-10-05')).toBeUndefined();
  });

  it('passesUnitTest passes at 85% and above', () => {
    expect(passesUnitTest(0.85)).toBe(true);
    expect(passesUnitTest(1)).toBe(true);
    expect(passesUnitTest(11 / 12)).toBe(true);
    expect(passesUnitTest(10 / 12)).toBe(false);
    expect(passesUnitTest(0)).toBe(false);
    expect(passesUnitTest(Number.NaN)).toBe(false);
  });

  it('productionGradedOf counts production skill outcomes only', () => {
    const out = (skill: Skill) => ({ skill, firstTryCorrect: true, weight: 1 });
    expect(productionGradedOf({})).toBe(0);
    expect(productionGradedOf({ skillOutcomes: [] })).toBe(0);
    expect(
      productionGradedOf({
        skillOutcomes: [out('production'), out('recognition'), { ...out('production'), firstTryCorrect: false }, out('listening'), out('speaking')],
      }),
    ).toBe(2);
  });

  it('productionGradedOf on a real finished session counts the authored production exercises', () => {
    const lesson = bundle.units.find((u) => u.id === 'u02')!.lessonsData.find((l) => l.id === 'u02.l2')!;
    const { s } = playPerfect(lesson, 'm', { levels: uniform(3), lexicon: bundle.lexicon });
    const summary = finishSession(s, lesson);
    const authoredProduction = lesson.exercises.filter((e) => isProductionKind(e.kind)).length;
    expect(authoredProduction).toBeGreaterThan(0);
    // Counted by the authored kind, so transforms to type_ar or listen_type do not change it.
    expect(productionGradedOf(summary)).toBe(authoredProduction);
    expect(productionGradedOf({ ...summary, skillOutcomes: undefined })).toBe(0);
  });
});

// ---- the offer ----------------------------------------------------------------------------------------

describe('testOutOffer', () => {
  it('offers the checkpoint after two good consecutive lessons of a unit that has one', () => {
    const offer = offerOf([run('u01.l1'), run('u01.l2')]);
    expect(offer).toEqual({
      unitId: 'u01',
      target: { kind: 'checkpoint', unitId: 'u01' },
      skips: [lessonStep('u01.l3'), lessonStep('u01.l4'), lessonStep('u01.l5')],
    });
  });

  it('offers a unit test when the unit has no checkpoint', () => {
    const offer = offerOf([run('u02.l1'), run('u02.l2')], done(lessonStep('u02.l1'), lessonStep('u02.l2')));
    expect(offer?.target).toEqual({ kind: 'unittest', unitId: 'u02' });
    expect(offer?.unitId).toBe('u02');
    expect(lessonIds(offer!.skips)).toEqual(['u02.l3', 'u02.l4', 'u02.l5']);
  });

  it('takes the checkpoint from the path, not from the section metadata', () => {
    // u02's section is the same as u01's; only u01 has a checkpoint step.
    expect(syntheticSteps.filter((s) => s.kind === 'checkpoint')).toEqual([{ kind: 'checkpoint', unitId: 'u01' }]);
    const noCheckpointStep = syntheticSteps.filter((s) => s.kind !== 'checkpoint');
    expect(offerOf([run('u01.l1'), run('u01.l2')], undefined, synthetic, noCheckpointStep)?.target).toEqual({ kind: 'unittest', unitId: 'u01' });
  });

  it('falls back to the unit test when the unit checkpoint is already done', () => {
    const completed = done(lessonStep('u01.l1'), lessonStep('u01.l2'), { kind: 'checkpoint', unitId: 'u01' });
    const offer = offerOf([run('u01.l1'), run('u01.l2')], completed);
    expect(offer?.target).toEqual({ kind: 'unittest', unitId: 'u01' });
  });

  it('qualifies exactly at 95% accuracy and a 50% production share', () => {
    expect(offerOf([run('u01.l1', { accuracy: 19 / 20, graded: 20, productionGraded: 10 }), run('u01.l2', { accuracy: 0.95, graded: 16, productionGraded: 8 })])).not.toBeNull();
  });

  it('does not qualify below 95% accuracy', () => {
    expect(offerOf([run('u01.l1'), run('u01.l2', { accuracy: 0.94 })])).toBeNull();
    expect(offerOf([run('u01.l1', { accuracy: 0.9 }), run('u01.l2')])).toBeNull();
  });

  it('does not qualify below a 50% production share', () => {
    expect(offerOf([run('u01.l1'), run('u01.l2', { graded: 100, productionGraded: 49 })])).toBeNull();
    expect(offerOf([run('u01.l1', { graded: 16, productionGraded: 0 }), run('u01.l2')])).toBeNull();
  });

  it('needs graded exercises and finite numbers', () => {
    expect(offerOf([run('u01.l1'), run('u01.l2', { graded: 0, productionGraded: 0 })])).toBeNull();
    expect(offerOf([run('u01.l1'), run('u01.l2', { accuracy: Number.NaN })])).toBeNull();
    expect(offerOf([run('u01.l1'), run('u01.l2', { graded: Number.NaN })])).toBeNull();
  });

  it('needs two runs, and only the last two count', () => {
    expect(offerOf([])).toBeNull();
    expect(offerOf([run('u01.l2')])).toBeNull();
    expect(offerOf([run('u01.l1', { accuracy: 0.5 }), run('u01.l2'), run('u01.l3')])).not.toBeNull();
    expect(offerOf([run('u01.l1'), run('u01.l2'), run('u01.l3', { accuracy: 0.5 })])).toBeNull();
  });

  it('does not offer when the two runs are in different units', () => {
    expect(offerOf([run('u01.l4'), run('u02.l1')], done())).toBeNull();
    expect(offerOf([run('u02.l1'), run('u01.l2')], done())).toBeNull();
  });

  it('does not count a replay of the same lesson twice', () => {
    expect(offerOf([run('u01.l1'), run('u01.l1')])).toBeNull();
  });

  it('needs lessons that are consecutive in path order', () => {
    expect(offerOf([run('u01.l1'), run('u01.l3')])).toBeNull();
    expect(offerOf([run('u01.l2'), run('u01.l1')])).toBeNull();
    expect(offerOf([run('u01.l2'), run('u01.l3')])).not.toBeNull();
  });

  it('does not offer when the unit has no incomplete lesson step left', () => {
    const all = done(...syntheticSteps.filter((s) => s.kind === 'lesson' && s.lessonId.startsWith('u01.')));
    expect(offerOf([run('u01.l4'), run('u01.l5')], all)).toBeNull();
    // ... but the last incomplete lesson alone is still offered.
    const allButLast = done(...[1, 2, 3, 4].map((n) => lessonStep(`u01.l${n}`)));
    const offer = offerOf([run('u01.l3'), run('u01.l4')], allButLast);
    expect(lessonIds(offer!.skips)).toEqual(['u01.l5']);
  });

  it('skips lists only the incomplete lesson steps, in path order', () => {
    const completed = done(lessonStep('u01.l1'), lessonStep('u01.l2'), lessonStep('u01.l4'));
    const offer = offerOf([run('u01.l1'), run('u01.l2')], completed);
    expect(lessonIds(offer!.skips)).toEqual(['u01.l3', 'u01.l5']);
    expect(offer!.skips.length).toBeGreaterThan(0);
  });

  it('ignores runs that are not lessons of the path (reviews, checkpoints, unit tests, unknown ids)', () => {
    expect(offerOf([run('review.2026-10-05'), run('review.2026-10-06')])).toBeNull();
    expect(offerOf([run('u01.l1'), run('checkpoint.u01')])).toBeNull();
    expect(offerOf([run('u01.l1'), run('unittest.u01')])).toBeNull();
    expect(offerOf([run('u01.l1'), run('u01.l9')])).toBeNull();
    expect(offerOf([run('x'), run('y')])).toBeNull();
  });

  it('a unit without a checkpoint needs a buildable unit test', () => {
    // u03 has 6 eligible exercises: no unit test, no offer.
    expect(offerOf([run('u03.l1'), run('u03.l2')], done(lessonStep('u03.l1'), lessonStep('u03.l2')))).toBeNull();
    // u04 has 15: offered.
    expect(offerOf([run('u04.l1'), run('u04.l2')], done(lessonStep('u04.l1'), lessonStep('u04.l2')))?.target).toEqual({ kind: 'unittest', unitId: 'u04' });
    // A checkpoint needs no unit test, whatever the unit's size.
    const tiny = makeBundle([{ id: 'u05', checkpoint: true, lessons: [lessonData('u05', 1, { prod: 1 }), lessonData('u05', 2, { prod: 1 }), lessonData('u05', 3, { prod: 1 })] }]);
    const completed = done(lessonStep('u05.l1'), lessonStep('u05.l2'));
    expect(offerOf([run('u05.l1'), run('u05.l2')], completed, tiny, pathOf(tiny))?.target).toEqual({ kind: 'checkpoint', unitId: 'u05' });
  });
});

describe('testOutOffer on the real course', () => {
  it('offers the checkpoint of u01 and a unit test for u12 (no checkpoint)', () => {
    const u01 = testOutOffer({ bundle, steps: realSteps, completed: done(lessonStep('u01.l1'), lessonStep('u01.l2')), runs: [run('u01.l1'), run('u01.l2')] });
    expect(u01?.target).toEqual({ kind: 'checkpoint', unitId: 'u01' });
    expect(lessonIds(u01!.skips)).toEqual(['u01.l3', 'u01.l4', 'u01.l5', 'u01.l6', 'u01.l7', 'u01.l8']); // l6-l8: the catch-up lessons (ADR 0023)
    const u12 = testOutOffer({ bundle, steps: realSteps, completed: done(lessonStep('u12.l1'), lessonStep('u12.l2')), runs: [run('u12.l1'), run('u12.l2')] });
    expect(u12?.target).toEqual({ kind: 'unittest', unitId: 'u12' });
    expect(lessonIds(u12!.skips)).toEqual(bundle.units.find((u) => u.id === 'u12')!.lessonsData.map((l) => l.id).slice(2)); // catch-up lessons included (ADR 0023)
  });

  it('the path has a checkpoint step exactly for the units whose data has a checkpoint', () => {
    for (const unit of bundle.units) {
      expect(realSteps.some((s) => s.kind === 'checkpoint' && s.unitId === unit.id), unit.id).toBe(unit.checkpoint !== undefined);
    }
  });
});

// ---- the unit test ------------------------------------------------------------------------------------

describe('buildUnitTest (synthetic)', () => {
  const build = (unitId: string, seed: string | number = 'seed', b = synthetic) => buildUnitTest(b, unitId, seed);

  it('has the synthetic lesson shape', () => {
    const lesson = build('u02')!;
    expect(lesson.id).toBe('unittest.u02');
    expect(isUnitTestLessonId(lesson.id)).toBe(true);
    expect(lesson.type).toBe('frame');
    expect(lesson.newItems).toEqual([]);
    expect(lesson.reviewItems).toEqual([]); // the synthetic exercises test no lexicon item
    expect(lesson.exercises).toHaveLength(UNIT_TEST_SIZE);
  });

  it('is deterministic for a seed, and a number seed works too', () => {
    expect(build('u02', 'a')).toEqual(build('u02', 'a'));
    expect(build('u02', 7)).toEqual(build('u02', 7));
    expect(build('u02', 7)).toEqual(buildUnitTest(synthetic, 'u02', 7));
  });

  it('draws a different test for a different seed', () => {
    const tags = (seed: string) => build('u02', seed)!.exercises.map(tagOf).join('|');
    const first = tags('s0');
    expect(['s1', 's2', 's3', 's4', 's5'].some((s) => tags(s) !== first)).toBe(true);
  });

  it('takes production exercises first, spread over the lessons', () => {
    const lesson = build('u02')!;
    // 16 production exercises exist: all 12 picks are production, 3 from each of the 4 lessons (the story gives none).
    expect(lesson.exercises.every((e) => PRODUCTION.includes(e.kind))).toBe(true);
    const per = new Map<string, number>();
    for (const e of lesson.exercises) per.set(lessonOfTag(e), (per.get(lessonOfTag(e)) ?? 0) + 1);
    expect([...per].sort()).toEqual([['u02.l1', 3], ['u02.l2', 3], ['u02.l3', 3], ['u02.l4', 3]]);
    // No exercise twice.
    expect(new Set(lesson.exercises.map(tagOf)).size).toBe(UNIT_TEST_SIZE);
  });

  it('fills with recognition exercises when fewer than 12 production ones exist', () => {
    for (const seed of ['a', 'b', 'c']) {
      const lesson = build('u04', seed)!;
      expect(lesson.exercises).toHaveLength(UNIT_TEST_SIZE);
      const production = lesson.exercises.filter((e) => PRODUCTION.includes(e.kind));
      // All 6 production exercises of the unit are in, whatever the seed ...
      expect(production.map(tagOf).sort()).toEqual(
        synthetic.units.find((u) => u.id === 'u04')!.lessonsData.flatMap((l) => l.exercises.filter((e) => PRODUCTION.includes(e.kind)).map(tagOf)).sort(),
      );
      // ... plus 6 recognition ones from the same lessons, no more than the unit has of each.
      expect(lesson.exercises.length - production.length).toBe(6);
      for (const lessonId of ['u04.l1', 'u04.l2', 'u04.l3']) expect(lesson.exercises.some((e) => lessonOfTag(e) === lessonId)).toBe(true);
    }
  });

  it('never uses intro cards, tips, dialogues, speaking or the exercises of real_life or story lessons', () => {
    for (const unitId of ['u01', 'u02', 'u04']) {
      for (const seed of ['a', 'b', 'c', 'd']) {
        const lesson = build(unitId, seed)!;
        for (const e of lesson.exercises) {
          expect(['intro_card', 'grammar_tip', 'tip_card', 'dialogue', 'story', 'speak', 'speak_respond']).not.toContain(e.kind);
          expect(lessonOfTag(e)).not.toBe(`${unitId}.l5`);
        }
      }
    }
  });

  it('is built from authored exercises only (the very same objects)', () => {
    const authored = new Set(synthetic.units.flatMap((u) => u.lessonsData.flatMap((l) => l.exercises)));
    for (const e of build('u02')!.exercises) expect(authored.has(e)).toBe(true);
  });

  it('leaves out kinds the course does not enable', () => {
    const enabled = ALL_KINDS.filter((k) => k !== 'type_ar' && k !== 'listen_select');
    const b = makeBundle(
      [{ id: 'u02', lessons: [1, 2, 3, 4].map((n) => lessonData('u02', n, { prod: 6, rec: 4 })) }],
      { enabled },
    );
    for (const seed of ['a', 'b', 'c']) {
      const kinds = new Set(build('u02', seed, b)!.exercises.map((e) => e.kind));
      expect(kinds.has('type_ar')).toBe(false);
      expect(kinds.has('listen_select')).toBe(false);
    }
  });

  it('returns null for an unknown unit and when fewer than 8 exercises are eligible', () => {
    expect(build('u99')).toBeNull();
    expect(build('u03')).toBeNull();
    const eligible = (n: number) => makeBundle([{ id: 'u06', lessons: [lessonData('u06', 1, { prod: Math.ceil(n / 2), rec: Math.floor(n / 2) })] }]);
    expect(build('u06', 'a', eligible(7))).toBeNull();
    const exactly8 = build('u06', 'a', eligible(8))!;
    expect(exactly8.exercises).toHaveLength(8);
    expect(build('u06', 'a', eligible(40))!.exercises).toHaveLength(UNIT_TEST_SIZE);
    // A unit made only of a story has no unit test.
    expect(build('u06', 'a', makeBundle([{ id: 'u06', lessons: [lessonData('u06', 1, { prod: 20, rec: 20, type: 'real_life' })] }]))).toBeNull();
    expect(build('u06', 'a', makeBundle([{ id: 'u06', lessons: [lessonData('u06', 1, { prod: 20, rec: 20, type: 'story' })] }]))).toBeNull();
    // A story lesson next to ordinary lessons contributes nothing to the test.
    const withStory = makeBundle([{ id: 'u06', lessons: [1, 2, 3].map((n) => lessonData('u06', n, { prod: 6, rec: 4 })).concat(lessonData('u06', 6, { prod: 20, rec: 20, type: 'story' })) }]);
    for (const e of build('u06', 'a', withStory)!.exercises) expect(lessonOfTag(e)).not.toBe('u06.l6');
  });

  it('lists the lexicon items the exercises test in reviewItems', () => {
    const item = (id: string, text: string, introducedIn: string): LexiconItem => ({
      id,
      kind: 'word',
      text: ar(text),
      he: ['x'],
      audio: [],
      introducedIn,
      reviewStatus: 'draft',
    });
    const lexicon = Object.fromEntries(
      [item('w.shukran', 'شكرا', 'u07.l1'), item('w.shway', 'شوي', 'u07.l2'), item('w.ana', 'أنا', 'u07.l2'), item('w.unused', 'هو', 'u07.l1')].map((i) => [i.id, i]),
    );
    const l1 = lessonData('u07', 1, { prod: 3, rec: 1 });
    const l2 = lessonData('u07', 2, { prod: 2 });
    l1.exercises.push(tile('شكرا'));
    l2.exercises.push(tile('شوي'), tile('أنا'));
    const b = makeBundle([{ id: 'u07', lessons: [l1, l2] }], { lexicon });
    const lesson = build('u07', 'a', b)!;
    // 9 eligible exercises, all of them in: three test an item, the rest none.
    expect(lesson.exercises).toHaveLength(9);
    expect([...lesson.reviewItems].sort()).toEqual(['w.ana', 'w.shukran', 'w.shway']);
    expect(new Set(lesson.reviewItems).size).toBe(lesson.reviewItems.length);
  });

  it('never lists a word only an extension lesson teaches, though a path exercise holds its Arabic (ADR 0035 §3)', () => {
    const item = (id: string, text: string, introducedIn: string): LexiconItem => ({
      id,
      kind: 'word',
      text: ar(text),
      he: ['x'],
      audio: [],
      introducedIn,
      reviewStatus: 'draft',
    });
    // وصل is "arrived" in the path lesson u07.l1 (no item of its own) and "a receipt" in the extension lesson u07.l3.
    const lexicon = Object.fromEntries([item('w.shukran', 'شكرا', 'u07.l1'), item('w.receipt', 'وصل', 'u07.l3')].map((i) => [i.id, i]));
    const l1 = lessonData('u07', 1, { prod: 4, rec: 2 });
    const l2 = lessonData('u07', 2, { prod: 3 });
    l1.exercises.push(tile('شكرا'), tile('وصل'));
    const extra = lessonData('u07', 3, { prod: 2 });
    extra.exercises.push(tile('وصل'));
    const b = makeBundle([{ id: 'u07', lessons: [l1, l2], extras: [extra] }], { lexicon });
    const lesson = build('u07', 'a', b)!;
    // 11 eligible exercises, all of them from the two path lessons.
    expect(lesson.exercises).toHaveLength(11);
    expect(lesson.exercises.map(lessonOfTag)).not.toContain('u07.l3');
    expect(lesson.reviewItems).toEqual(['w.shukran']);
  });
});

describe('buildUnitTest (real course)', () => {
  // Section 0 (u00) is off the guided path and teaches no items, so no test-out ever offers its unit test.
  const noCheckpoint = bundle.units.filter((u) => !u.checkpoint && u.lessonsData.length >= 3 && u.section !== 0);

  it('the real course has units without a checkpoint to test this on', () => {
    expect(noCheckpoint.length).toBeGreaterThan(0);
  });

  it('every unit without a checkpoint and 3+ lessons gets a unit test of 12 authored exercises', () => {
    for (const unit of noCheckpoint) {
      const test = buildUnitTest(bundle, unit.id, '2026-10-05');
      expect(test, unit.id).not.toBeNull();
      expect(test!.id).toBe(`unittest.${unit.id}`);
      expect(test!.exercises, unit.id).toHaveLength(UNIT_TEST_SIZE);
      const authored = new Map(unit.lessonsData.flatMap((l) => l.exercises.map((e) => [e, l] as const)));
      for (const e of test!.exercises) {
        const lesson = authored.get(e);
        expect(lesson, `${unit.id} ${e.kind}`).toBeDefined(); // the very same authored object
        expect(lesson!.type).not.toBe('real_life');
        expect(lesson!.type).not.toBe('story');
        expect(['intro_card', 'grammar_tip', 'tip_card', 'dialogue', 'story', 'speak', 'speak_respond']).not.toContain(e.kind);
        expect(bundle.course.enabledExerciseKinds).toContain(e.kind);
      }
      // Every lesson that has production exercises contributes. A unit with more such lessons than the test has places
      // (u51: 13 for 12) fills them one lesson each, and the last, partial round of the round-robin leaves the rest out.
      const production = (l: Lesson) => l.exercises.filter((e) => PRODUCTION.includes(e.kind)).length;
      const withProduction = unit.lessonsData.filter((l) => l.type !== 'real_life' && l.type !== 'story' && production(l) > 0);
      const contributing = withProduction.filter((lesson) => test!.exercises.some((e) => authored.get(e) === lesson));
      if (withProduction.length <= UNIT_TEST_SIZE) {
        for (const lesson of withProduction) expect(contributing, `${unit.id} ${lesson.id} contributes`).toContain(lesson);
      } else {
        expect(contributing, `${unit.id}: one exercise from each of ${UNIT_TEST_SIZE} lessons`).toHaveLength(UNIT_TEST_SIZE);
      }
      // reviewItems are real lexicon items of the unit's course.
      for (const id of test!.reviewItems) expect(bundle.lexicon[id], id).toBeDefined();
      expect(test!.reviewItems.length, unit.id).toBeGreaterThan(0);
      expect(buildUnitTest(bundle, unit.id, '2026-10-05')).toEqual(test);
    }
  });

  it('puts production first: all 12 are production when the unit has 12 or more', () => {
    for (const unit of noCheckpoint) {
      const production = unit.lessonsData
        .filter((l) => l.type !== 'real_life' && l.type !== 'story')
        .flatMap((l) => l.exercises)
        .filter((e) => PRODUCTION.includes(e.kind));
      const test = buildUnitTest(bundle, unit.id, 's')!;
      const picked = test.exercises.filter((e) => PRODUCTION.includes(e.kind)).length;
      expect(picked, unit.id).toBe(Math.min(UNIT_TEST_SIZE, production.length));
    }
  });

  it('every exercise plays in createSession, untouched by transforms, and a perfect run scores 1', () => {
    for (const unit of noCheckpoint) {
      const test = buildUnitTest(bundle, unit.id, 'play')!;
      // Challenge level 3 everywhere would transform an ordinary lesson; a unit test runs as authored.
      const s = createSession(test, open, { levels: uniform(3), lexicon: bundle.lexicon });
      expect(s.exercises.map((x) => x.exercise)).toEqual(test.exercises.map(asPlayed));
      expect(s.exercises.every((x) => x.originalKind === undefined && x.ui === undefined)).toBe(true);
      expect(s.totalGraded).toBe(UNIT_TEST_SIZE);
      for (const g of ['m', 'f'] as const) {
        const { s: finished, answered } = playPerfect(test, g, { levels: uniform(3), lexicon: bundle.lexicon });
        expect(answered, `${unit.id} ${g}`).toBe(UNIT_TEST_SIZE);
        const summary = finishSession(finished, test);
        expect(summary.accuracy).toBe(1);
        expect(summary.graded).toBe(UNIT_TEST_SIZE);
        expect(passesUnitTest(summary.accuracy)).toBe(true);
      }
    }
  });
});

// ---- completion ---------------------------------------------------------------------------------------

describe('testOutCompletion', () => {
  it('lists only the incomplete lesson steps of the unit, in path order, and their newItems', () => {
    const completed = done(lessonStep('u01.l1'), lessonStep('u01.l2'), lessonStep('u01.l4'), lessonStep('u02.l1'));
    const result = testOutCompletion({ bundle: synthetic, steps: syntheticSteps, completed, unitId: 'u01' });
    expect(lessonIds(result.steps)).toEqual(['u01.l3', 'u01.l5']);
    expect(result.newItems).toEqual(['u01.l3.a', 'u01.l3.b', 'u01.l5.a', 'u01.l5.b']);
  });

  it('never includes the checkpoint step, other units or completed lessons', () => {
    const result = testOutCompletion({ bundle: synthetic, steps: syntheticSteps, completed: done(), unitId: 'u01' });
    expect(lessonIds(result.steps)).toEqual(['u01.l1', 'u01.l2', 'u01.l3', 'u01.l4', 'u01.l5']);
    expect(result.steps.every((s) => s.kind === 'lesson')).toBe(true);
  });

  it('is empty for a finished or unknown unit', () => {
    const all = done(...syntheticSteps);
    expect(testOutCompletion({ bundle: synthetic, steps: syntheticSteps, completed: all, unitId: 'u01' })).toEqual({ steps: [], newItems: [] });
    expect(testOutCompletion({ bundle: synthetic, steps: syntheticSteps, completed: done(), unitId: 'u99' })).toEqual({ steps: [], newItems: [] });
  });

  it('deduplicates newItems shared by lessons, keeping path order', () => {
    const l1 = lessonData('u08', 1, { prod: 1 });
    const l2 = lessonData('u08', 2, { prod: 1 });
    l1.newItems = ['w.a', 'w.b'];
    l2.newItems = ['w.b', 'w.c', 'w.a'];
    const b = makeBundle([{ id: 'u08', lessons: [l1, l2] }]);
    const result = testOutCompletion({ bundle: b, steps: pathOf(b), completed: done(), unitId: 'u08' });
    expect(result.newItems).toEqual(['w.a', 'w.b', 'w.c']);
  });

  it('still completes a path step whose lesson is not in the bundle (no items from it)', () => {
    const steps: PathStep[] = [...syntheticSteps, lessonStep('u01.l6')];
    const result = testOutCompletion({ bundle: synthetic, steps, completed: done(), unitId: 'u01' });
    expect(lessonIds(result.steps)).toContain('u01.l6');
    expect(result.newItems.some((i) => i.startsWith('u01.l6'))).toBe(false);
  });

  it('on the real course: the remaining lessons of u12 and their newItems', () => {
    const u12 = bundle.units.find((u) => u.id === 'u12')!;
    const result = testOutCompletion({ bundle, steps: realSteps, completed: done(lessonStep('u12.l1'), lessonStep('u12.l2')), unitId: 'u12' });
    expect(lessonIds(result.steps)).toEqual(u12.lessonsData.map((l) => l.id).filter((id) => !['u12.l1', 'u12.l2'].includes(id)));
    const expected = [...new Set(u12.lessonsData.filter((l) => !['u12.l1', 'u12.l2'].includes(l.id)).flatMap((l) => l.newItems))];
    expect(result.newItems).toEqual(expected);
  });
});

describe('lessonRunOf', () => {
  it('counts graded and production from the same skill outcomes, so a dialogue cannot push the share above 1', () => {
    const outcome = (skill: 'production' | 'recognition') => ({ skill, correct: true, weight: 1 }) as never;
    const run = lessonRunOf('u01.l2', { accuracy: 1, graded: 2, skillOutcomes: [outcome('production'), outcome('production'), outcome('production'), outcome('recognition')] });
    expect(run).toEqual({ lessonId: 'u01.l2', accuracy: 1, graded: 4, productionGraded: 3 });
  });

  it('falls back to summary.graded without outcomes', () => {
    expect(lessonRunOf('u01.l2', { accuracy: 0.5, graded: 6 })).toEqual({ lessonId: 'u01.l2', accuracy: 0.5, graded: 6, productionGraded: 0 });
  });
});
