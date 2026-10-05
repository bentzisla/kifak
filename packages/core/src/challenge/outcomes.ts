import { recordOutcome, type ChallengeMode, type ChallengeState } from './controller';
import type { Skill } from './skills';

/** One graded first try as `finishSession` reports it for the challenge controller (ADR 0008 §4). */
export interface SkillOutcome {
  skill: Skill;
  firstTryCorrect: boolean;
  /** 0.5 for self-graded speaking ("I said it right"), else 1. */
  weight: number;
}

/** Fold a lesson's skill outcomes into the challenge state, in order, with `recordOutcome`. */
export function applySkillOutcomes(
  state: ChallengeState,
  outcomes: readonly SkillOutcome[],
  mode: ChallengeMode = 'adaptive',
): ChallengeState {
  return outcomes.reduce((s, o) => recordOutcome(s, o.skill, o.firstTryCorrect, { weight: o.weight, mode }), state);
}
