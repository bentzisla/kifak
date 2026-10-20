import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import type { ChallengeLevel } from './controller';
import type { Skill } from './skills';
import { LONG_ANSWER, isLongAnswer, transformExercise } from './transforms';

// Ben, 2026-10-20 (option B): a long exercise never loses its tiles. Every tile_build and translate_select of the real
// course, at the highest challenge levels: a long answer keeps its tiles / options, a short one is still turned into typing.
const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const top: Record<Skill, ChallengeLevel> = { recognition: 3, production: 3, listening: 3, speaking: 3 } as Record<Skill, ChallengeLevel>;
const exercises = bundle.units.flatMap((u) => u.lessonsData.flatMap((l) => l.exercises.map((ex, i) => ({ ex, at: `${l.id}#${i}` }))));
const tiles = exercises.filter((x): x is { ex: Extract<Exercise, { kind: 'tile_build' }>; at: string } => x.ex.kind === 'tile_build');
const choices = exercises.filter((x): x is { ex: Extract<Exercise, { kind: 'translate_select' }>; at: string } => x.ex.kind === 'translate_select');

describe('long answers keep their support (ADR 0008 §4, 2026-10-20)', () => {
  it('the threshold is more than 5 words or more than 3 lexicon items', () => {
    expect(LONG_ANSWER).toEqual({ words: 5, items: 3 });
  });

  it('no long tile_build becomes typing; short ones still do', () => {
    const long = tiles.filter(({ ex }) => isLongAnswer([ex.answer, ...(ex.alsoAccept ?? [])], lexicon));
    // 23 on the course of 2026-10-20 (each answer word counted once: a chunk covers its words).
    expect(long.length).toBeGreaterThanOrEqual(20);
    for (const { ex, at } of long) expect(transformExercise(ex, top, { lexicon }).exercise.kind, at).toBe('tile_build');
    const short = tiles.filter((x) => !long.includes(x));
    const typed = short.filter(({ ex }) => transformExercise(ex, top, { lexicon }).exercise.kind === 'type_ar');
    expect(typed.length).toBeGreaterThan(short.length * 0.8);
  });

  it('no long translate_select becomes typing; short ones still do', () => {
    const long = choices.filter(({ ex }) => ex.options[ex.answer] && isLongAnswer([ex.options[ex.answer]!], lexicon));
    for (const { ex, at } of long) expect(transformExercise(ex, top, { lexicon }).exercise.kind, at).toBe('translate_select');
    const short = choices.filter((x) => !long.includes(x));
    const typed = short.filter(({ ex }) => transformExercise(ex, top, { lexicon }).exercise.kind === 'type_ar');
    expect(typed.length).toBeGreaterThan(0);
  });

  it('u24.l4 "ופתאום השעה נהייתה שש" (4 words, 3 items) is short and is still typed at the top level', () => {
    const x = tiles.find(({ ex }) => ex.promptHe === 'ופתאום השעה נהייתה שש')!;
    expect(isLongAnswer([x.ex.answer], lexicon)).toBe(false);
    expect(transformExercise(x.ex, top, { lexicon }).exercise.kind).toBe('type_ar');
  });
});
