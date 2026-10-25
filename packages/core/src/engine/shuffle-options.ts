import type { Exercise } from '@app/content-schema';
import { hash, rng, shuffle } from '../practice/rng';

/**
 * QA-01: authored choice options are written with the right answer first more than half the time, so they are shown in a
 * seeded order instead. The engine re-presents the exercise (options permuted, `answer` remapped) on its session slot, so
 * the player, `checkAnswer` and the mistake classifier all read one consistent exercise. The seed comes from the caller
 * (`SessionOptions.seed`; core never reads a clock or `Math.random`) and is mixed with the slot and the attempt, so a
 * re-queued exercise comes back in a new order.
 */

/** The seed of one showing of a slot: the session seed, the slot and the attempt. */
export function presentationSeed(seed: number, slot: number, attempt: number): number {
  return hash(`choices|${seed}|${slot}|${attempt}`);
}

function permute<T>(options: readonly T[], answer: number, seed: number): { options: T[]; answer: number } {
  const order = shuffle(
    options.map((_, i) => i),
    rng(seed),
  );
  return { options: order.map((i) => options[i]!), answer: order.indexOf(answer) };
}

/**
 * `exercise` with its choice options in the order of `seed`: `listen_select`, `read_select`, `translate_select`,
 * `what_would_you_say`, `fill_gap`, every `select` line of a dialogue (a checkpoint too) and every `meaning` check of a
 * story (each line with a seed of its own). A story `reply` check is already shuffled (`storyReplyOptions`). Any other
 * exercise is returned as it is.
 */
export function presentChoices(exercise: Exercise, seed: number): Exercise {
  switch (exercise.kind) {
    case 'listen_select':
    case 'read_select':
    case 'fill_gap': {
      const p = permute(exercise.options, exercise.answer, seed);
      return { ...exercise, options: p.options, answer: p.answer };
    }
    case 'translate_select':
    case 'what_would_you_say': {
      const p = permute(exercise.options, exercise.answer, seed);
      return { ...exercise, options: p.options, answer: p.answer };
    }
    case 'dialogue': {
      if (!exercise.lines.some((l) => l.userTask === 'select' && l.options)) return exercise;
      return {
        ...exercise,
        lines: exercise.lines.map((l, i) => {
          if (l.userTask !== 'select' || !l.options || l.answer === undefined) return l;
          const p = permute(l.options, l.answer, hash(`${seed}|line|${i}`));
          return { ...l, options: p.options, answer: p.answer };
        }),
      };
    }
    case 'story': {
      if (!exercise.lines.some((l) => l.check?.kind === 'meaning')) return exercise;
      return {
        ...exercise,
        lines: exercise.lines.map((l, i) => {
          const check = l.check;
          if (check?.kind !== 'meaning') return l;
          const p = permute(check.optionsHe, check.answer, hash(`${seed}|line|${i}`));
          return { ...l, check: { ...check, optionsHe: p.options, answer: p.answer } };
        }),
      };
    }
    default:
      return exercise;
  }
}
