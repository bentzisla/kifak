import {
  SKILLS,
  levelsOf,
  type ChallengeLevel,
  type ChallengeMode,
  type ChallengeState,
  type CheckpointResult,
  type Skill,
} from '@app/core';

import type { SessionWritten } from '../persist';

/** One skill's challenge level moving between two sessions. */
export type LevelChange = { skill: Skill; from: ChallengeLevel; to: ChallengeLevel };

/**
 * What a finished session earned, returned by `recordLessonResult`, `recordCheckpointResult` and `recordReviewResult`
 * for the Lesson Complete screen.
 */
export type SessionOutcome = {
  /** The XP this session was paid (XP v2: this is the number to show, not `SessionSummary.xp`). */
  xp: number;
  /** Distinct items this session graded good or easy (a new item graded good counts: it is also in `newCards`). */
  strengthened: number;
  /** Cards this session created, i.e. items the learner met for the first time. Always 0 for a review. */
  newCards: number;
  /** Checkpoints only: the score, the verdict (`passed`) and the items of the missed lines (for `startTargetedReview`). */
  checkpoint?: CheckpointResult;
  /**
   * Test-outs only (`recordTestOutResult`, ADR 0008 §6): whether the unit test / checkpoint passed, and how many lesson steps
   * passing marked completed (0 when it failed, or when the unit had none left).
   */
  testOut?: { passed: boolean; completedLessons: number };
  /** The challenge level of every skill after this session (always all 0 in 'gentle' mode). */
  challengeLevels: Record<Skill, ChallengeLevel>;
  /** The skills whose level moved because of this session, for level-up / level-down chips. Empty in 'gentle' mode. */
  levelChanges: LevelChange[];
};

export const zeroLevels = (): Record<Skill, ChallengeLevel> => ({ recognition: 0, production: 0, listening: 0, speaking: 0 });

/**
 * The `SessionOutcome` of a written session. `state` is the store BEFORE the session's own update: a lesson folds its
 * skill outcomes into the challenge state (`written.challenge`), so the levels are compared before and after; a
 * checkpoint or a review leaves the state alone, so its levels are the current ones and nothing changed.
 */
export function outcomeOf(written: SessionWritten, state: { challengeState: ChallengeState; prefs: { challenge: ChallengeMode } }): SessionOutcome {
  const before = written.challenge?.before ?? state.challengeState;
  const after = written.challenge?.after ?? state.challengeState;
  return {
    xp: written.xp,
    strengthened: written.strengthened,
    newCards: written.newCards,
    ...(written.checkpoint ? { checkpoint: written.checkpoint } : {}),
    ...levelOutcome(before, after, state.prefs.challenge),
  };
}

/** The levels a session is actually played at: all 0 in 'gentle' mode, whatever the stored state says. */
export function effectiveLevels(state: ChallengeState, mode: ChallengeMode): Record<Skill, ChallengeLevel> {
  return mode === 'gentle' ? zeroLevels() : levelsOf(state);
}

/** `before` -> `after` as the outcome's levels and the list of skills that moved. */
export function levelOutcome(
  before: ChallengeState,
  after: ChallengeState,
  mode: ChallengeMode,
): Pick<SessionOutcome, 'challengeLevels' | 'levelChanges'> {
  const from = effectiveLevels(before, mode);
  const to = effectiveLevels(after, mode);
  return {
    challengeLevels: to,
    levelChanges: SKILLS.filter((skill) => from[skill] !== to[skill]).map((skill) => ({ skill, from: from[skill], to: to[skill] })),
  };
}
