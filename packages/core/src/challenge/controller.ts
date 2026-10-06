import { SKILLS, type Skill } from './skills';

/**
 * Challenge controller (ADR 0008 §4): a rolling first-try accuracy per skill drives a level 0-3.
 * Pure and immutable: every call returns a new state, nothing reads a clock.
 * All thresholds are the constants below, so tuning is a one-line change.
 */

/** Last N graded first tries kept per skill. */
export const CHALLENGE_WINDOW_SIZE = 30;
/** Escalate one level when weighted accuracy is above this over at least `ESCALATE_MIN_SAMPLES` samples. */
export const ESCALATE_ABOVE = 0.9;
export const ESCALATE_MIN_SAMPLES = 12;
/** Ease one level when weighted accuracy is below this over at least `EASE_MIN_SAMPLES` samples. */
export const EASE_BELOW = 0.65;
export const EASE_MIN_SAMPLES = 8;
export const MAX_CHALLENGE_LEVEL = 3;
/** Weight of a self-graded speaking outcome ("I said it right"); the caller passes it as `opts.weight`. */
export const SELF_GRADED_WEIGHT = 0.5;

export type ChallengeLevel = 0 | 1 | 2 | 3;
export type ChallengeMode = 'adaptive' | 'gentle';

export interface ChallengeSample {
  /** Correct on the first try. */
  ok: boolean;
  /** Evidence weight, 1 for a normal answer. */
  w: number;
}

export interface SkillChallenge {
  level: ChallengeLevel;
  window: ChallengeSample[];
}

export type ChallengeState = Record<Skill, SkillChallenge>;

export interface RecordOptions {
  /** Default 1; self-graded speaking passes `SELF_GRADED_WEIGHT`. A weight that is not > 0 is ignored. */
  weight?: number;
  /** 'gentle' never leaves level 0. Default 'adaptive'. */
  mode?: ChallengeMode;
}

/** Float slack so exact-threshold accuracies (e.g. 27/30 = 0.9) never flip on rounding. */
const EPSILON = 1e-9;

export function emptyChallengeState(): ChallengeState {
  return {
    recognition: { level: 0, window: [] },
    production: { level: 0, window: [] },
    listening: { level: 0, window: [] },
    speaking: { level: 0, window: [] },
  };
}

export function levelsOf(state: ChallengeState): Record<Skill, ChallengeLevel> {
  const out = {} as Record<Skill, ChallengeLevel>;
  for (const skill of SKILLS) out[skill] = state[skill]?.level ?? 0;
  return out;
}

/** Weighted accuracy Σ w·ok / Σ w of a window, or `undefined` when it is empty. */
export function windowAccuracy(window: readonly ChallengeSample[]): number | undefined {
  let total = 0;
  let ok = 0;
  for (const s of window) {
    total += s.w;
    if (s.ok) ok += s.w;
  }
  return total > 0 ? ok / total : undefined;
}

/** Record one graded first try for `skill`; escalates or eases at most one level per call. */
export function recordOutcome(
  state: ChallengeState,
  skill: Skill,
  firstTryCorrect: boolean,
  opts: RecordOptions = {},
): ChallengeState {
  const weight = opts.weight ?? 1;
  const current = state[skill] ?? { level: 0, window: [] };
  const gentle = opts.mode === 'gentle';
  if (!(weight > 0) || !Number.isFinite(weight)) {
    // No usable evidence: nothing is recorded, but gentle mode still pins the level to 0.
    return gentle && current.level !== 0 ? { ...state, [skill]: { level: 0, window: current.window } } : state;
  }

  const window = [...current.window, { ok: firstTryCorrect, w: weight }].slice(-CHALLENGE_WINDOW_SIZE);

  // Gentle never leaves level 0; the window still fills so switching back to adaptive starts with evidence.
  if (gentle) return { ...state, [skill]: { level: 0, window } };

  const accuracy = windowAccuracy(window) ?? 0;
  let level = current.level;
  let next: SkillChallenge = { level, window };
  if (level < MAX_CHALLENGE_LEVEL && window.length >= ESCALATE_MIN_SAMPLES && accuracy - ESCALATE_ABOVE > EPSILON) {
    level = (level + 1) as ChallengeLevel;
    next = { level, window: [] };
  } else if (level > 0 && window.length >= EASE_MIN_SAMPLES && EASE_BELOW - accuracy > EPSILON) {
    level = (level - 1) as ChallengeLevel;
    next = { level, window: [] };
  }
  return { ...state, [skill]: next };
}
