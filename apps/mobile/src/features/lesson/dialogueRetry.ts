import type { Verdict } from '@app/core';

/**
 * A learner line of a `dialogue` is answered again in place after a miss (the whole dialogue is not replayed for it). Pure, so
 * it is unit-tested. The engine grades the FIRST attempt of each line; later attempts only decide when the line is done.
 * A `say` line (`recall`, ADR 0021) is done after its one answer, right or wrong: the answer was revealed in the bubble, so a
 * second try in place would be reading. A miss does not re-queue the dialogue either (ADR 0021 §3, amended 2026-10-23): its
 * items are graded `again` and come back through FSRS.
 */
export function judgeLineAttempt(a: { hasFirst: boolean; verdict: Verdict; skipped: boolean; recall?: boolean }): {
  /** This attempt is the line's graded answer (it is the first one). */
  recordAsAnswer: boolean;
  /** The line is finished: it was right (or almost), or not assessed. A wrong attempt leaves it open for another try. */
  resolves: boolean;
} {
  return { recordAsAnswer: !a.hasFirst, resolves: a.skipped || a.recall === true || a.verdict !== 'wrong' };
}
