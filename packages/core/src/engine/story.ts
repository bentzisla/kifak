import type { ArText, Exercise } from '@app/content-schema';
import { hash, rng, shuffle } from '../practice/rng';

/**
 * The `story` exercise (ADR 0014): helpers the engine, the answer checker and the player share, so that all of them
 * agree on which checks a story asks, in which order a `reply` check shows its options and which tiles a `build` check has.
 */

export type StoryExercise = Extract<Exercise, { kind: 'story' }>;
type StoryLineOf = StoryExercise['lines'][number];
export type StoryCheckOf = NonNullable<StoryLineOf['check']>;

/** A check of a story that is asked: the index of its line in `story.lines`, and the check itself. */
export interface AskedStoryCheck {
  line: number;
  check: StoryCheckOf;
}

/**
 * The checks of a story that are asked, in line order. With `skipListening` (sound off, ADR 0014 §4) the `build`
 * checks are left out (the line cannot be heard); the story and its other checks stay.
 */
export function storyAskedChecks(story: StoryExercise, prefs: { skipListening: boolean }): AskedStoryCheck[] {
  const out: AskedStoryCheck[] = [];
  story.lines.forEach((l, line) => {
    if (!l.check) return;
    if (prefs.skipListening && l.check.kind === 'build') return;
    out.push({ line, check: l.check });
  });
  return out;
}

/**
 * The options of a `reply` check, in the order the player shows them, and the index of the right one (the line's
 * own text). The order is a seeded shuffle of the line's Arabic, so the player and `checkAnswer` always agree.
 * Throws when the line has no `reply` check.
 */
export function storyReplyOptions(line: StoryLineOf): { options: ArText[]; correct: number } {
  const check = line.check;
  if (!check || check.kind !== 'reply') throw new Error('storyReplyOptions: the line has no reply check');
  const rand = rng(hash(`story.reply|${line.text.ar}`));
  const options = shuffle([line.text, ...check.distractors], rand);
  return { options, correct: options.indexOf(line.text) };
}

/**
 * The tiles of a `build` check: the words of the line plus its distractors, in a seeded order (seeded by the line's
 * Arabic, so it is the same on every showing). Throws when the line has no `build` check.
 */
export function storyBuildTiles(line: StoryLineOf): string[] {
  const check = line.check;
  if (!check || check.kind !== 'build') throw new Error('storyBuildTiles: the line has no build check');
  const words = line.text.ar.trim().split(/\s+/);
  return shuffle([...words, ...(check.distractors ?? [])], rng(hash(`story.build|${line.text.ar}`)));
}

/** A `dialogue` with no learner task line (an old story, ADR 0014 §6): the learner only follows it; it is not graded. */
export function isUngradedNarration(exercise: Exercise): boolean {
  return exercise.kind === 'dialogue' && !exercise.lines.some((l) => l.speaker === 'user' && l.userTask !== undefined);
}

/**
 * True when the player opens NO feedback sheet after this exercise's result: a `story` (its checks are confirmed in
 * place, ADR 0014 §4) and a dialogue with no learner line (`isUngradedNarration`, ADR 0014 §6).
 */
export function opensNoFeedbackSheet(exercise: Exercise): boolean {
  return exercise.kind === 'story' || isUngradedNarration(exercise);
}
