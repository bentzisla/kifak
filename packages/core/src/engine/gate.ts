import type { ItemId } from '@app/content-schema';
import type { SessionState } from './session';

/**
 * Checkpoint mastery gate (ADR 0008 §5). The score is the share of dialogue user lines that were right on the FIRST
 * attempt of their dialogue (`almost` counts as right, like accuracy); the per-line results are recorded at the first
 * submit of the dialogue slot, so a re-queued retry cannot raise it.
 */

/** A checkpoint passes at this score or higher. */
export const CHECKPOINT_PASS_SCORE = 0.7;

/** Float slack so exact-threshold scores (7 of 10 = 0.7) never flip on rounding. */
const EPSILON = 1e-9;

export interface CheckpointResult {
  /** 0..1. 0 when the session has no user line to answer (nothing to pass by skipping). */
  score: number;
  passed: boolean;
  /** Items of the user lines that were wrong on the first attempt, in dialogue order, for a targeted review. */
  missedItems: ItemId[];
}

export function passesCheckpoint(score: number): boolean {
  return score + EPSILON >= CHECKPOINT_PASS_SCORE;
}

/** User task lines of the dialogue slots the session plays (a line the learner never answered counts as not right). */
function userLineCount(state: SessionState): number {
  let n = 0;
  for (const { exercise } of state.exercises) {
    if (exercise.kind === 'dialogue') n += exercise.lines.filter((l) => l.speaker === 'user' && l.userTask !== undefined).length;
  }
  return n;
}

/**
 * Share of dialogue user lines correct on the first attempt. A session with no user line at all (the mic is off and
 * the speaking dialogue was dropped, or nothing was answered) scores 0: skipping cannot pass a checkpoint.
 */
export function checkpointScore(state: SessionState): number {
  const total = userLineCount(state);
  if (total === 0) return 0;
  let right = 0;
  for (const info of Object.values(state.firstTryInfo)) {
    for (const line of info.lines ?? []) if (line.verdict !== 'wrong') right++;
  }
  return Math.min(1, right / total);
}

/** Score, verdict and the items of the missed lines. */
export function checkpointResult(state: SessionState): CheckpointResult {
  const score = checkpointScore(state);
  const missed: ItemId[] = [];
  for (const slot of Object.keys(state.firstTryInfo).map(Number).sort((a, b) => a - b)) {
    for (const line of state.firstTryInfo[slot]!.lines ?? []) {
      if (line.verdict !== 'wrong') continue;
      for (const id of line.items) if (!missed.includes(id)) missed.push(id);
    }
  }
  return { score, passed: passesCheckpoint(score), missedItems: missed };
}
