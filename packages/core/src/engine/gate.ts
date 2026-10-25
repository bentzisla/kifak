import type { ItemId } from '@app/content-schema';
import type { SessionState } from './session';

/**
 * Checkpoint mastery gate (ADR 0008 §5). The score is the share of ASSESSED dialogue user lines that were right on the
 * FIRST attempt of their dialogue (`almost` counts as right, like accuracy; a speaking line passed after a recognizer miss, `retried`, does not); the per-line results are recorded at the
 * first submit of the dialogue slot, so a re-queued retry cannot raise it.
 *
 * Skipped speaking lines (`{ kind: 'skipped' }`, the mic is off) are not assessed (ADR 0003 "never block the learner"):
 * they are left out of the score's denominator. When no line at all was assessed (every line skipped, or the speaking
 * dialogue was dropped by the `skipSpeaking` pref) the result is an unassessed pass: `assessed: false`, so the app can
 * show it as such and pay `checkpointXp(true, false)`.
 */

/** A checkpoint passes at this score or higher. */
export const CHECKPOINT_PASS_SCORE = 0.7;

/** Float slack so exact-threshold scores (7 of 10 = 0.7) never flip on rounding. */
const EPSILON = 1e-9;

export interface CheckpointResult {
  /** 0..1; 1 when nothing was assessed (`assessed: false`). */
  score: number;
  passed: boolean;
  /** False when no user line was assessed (all skipped, or the dialogue was dropped by the prefs): an unassessed pass. */
  assessed: boolean;
  /** Items of the user lines that were wrong on the first attempt, in dialogue order, for a targeted review. */
  missedItems: ItemId[];
  /** Assessed user lines. Absent when unassessed. */
  assessedLines?: number;
  /**
   * Assessed `say` lines (ADR 0021 §4) answered from memory and checked: right on the first try, by the recognizer or typed,
   * not "I said it right" and not after a recognizer miss. The completion screen shows it against `assessedLines`. Absent when unassessed.
   */
  fromMemory?: number;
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

/** First-attempt lines the learner skipped, and the assessed ones that were right. */
function lineTally(state: SessionState): { skipped: number; right: number } {
  let skipped = 0;
  let right = 0;
  for (const info of Object.values(state.firstTryInfo)) {
    for (const line of info.lines ?? []) {
      if (line.skipped) skipped++;
      else if (line.verdict !== 'wrong' && !line.retried) right++;
    }
  }
  return { skipped, right };
}

/** User lines the checkpoint assesses: every user line of the played dialogues minus the ones the learner skipped. */
function assessedLineCount(state: SessionState): number {
  return userLineCount(state) - lineTally(state).skipped;
}

/** True when at least one user line is (or, before it is answered, will be) assessed. */
export function checkpointAssessed(state: SessionState): boolean {
  return assessedLineCount(state) > 0;
}

/**
 * Share of ASSESSED dialogue user lines correct on the first attempt (skipped lines are not in the denominator).
 * 0 when there is no assessed line (nothing answered yet, or nothing to assess): `checkpointResult` turns that into
 * an unassessed pass.
 */
export function checkpointScore(state: SessionState): number {
  const total = assessedLineCount(state);
  if (total <= 0) return 0;
  return Math.min(1, lineTally(state).right / total);
}

/** Score, verdict and the items of the missed lines; an unassessed pass when no line was assessed. */
export function checkpointResult(state: SessionState): CheckpointResult {
  if (!checkpointAssessed(state)) return { score: 1, passed: true, assessed: false, missedItems: [] };
  const score = checkpointScore(state);
  const missed: ItemId[] = [];
  let fromMemory = 0;
  for (const slot of Object.keys(state.firstTryInfo).map(Number).sort((a, b) => a - b)) {
    for (const line of state.firstTryInfo[slot]!.lines ?? []) {
      if (line.userTask === 'say' && !line.skipped && line.verdict !== 'wrong' && !line.retried && !line.self) fromMemory++;
      if (line.verdict !== 'wrong' && !line.retried) continue;
      for (const id of line.items) if (!missed.includes(id)) missed.push(id);
    }
  }
  return { score, passed: passesCheckpoint(score), assessed: true, missedItems: missed, assessedLines: assessedLineCount(state), fromMemory };
}
