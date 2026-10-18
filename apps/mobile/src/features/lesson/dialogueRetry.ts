import type { Verdict } from '@app/core';

/**
 * A learner line of a `dialogue` is answered again in place after a miss (the whole dialogue is never replayed). Pure, so it
 * is unit-tested. The engine grades the FIRST attempt of each line; later attempts only decide when the line is done.
 */
export function judgeLineAttempt(a: { hasFirst: boolean; verdict: Verdict; skipped: boolean }): {
  /** This attempt is the line's graded answer (it is the first one). */
  recordAsAnswer: boolean;
  /** The line is finished: it was right (or almost), or not assessed. A wrong attempt leaves it open for another try. */
  resolves: boolean;
} {
  return { recordAsAnswer: !a.hasFirst, resolves: a.skipped || a.verdict !== 'wrong' };
}
