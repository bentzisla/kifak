import { describe, expect, it } from 'vitest';
import type { Exercise } from '@app/content-schema';
import {
  CHOICE_HARD_MS,
  EASY_BELOW_MEDIAN,
  ESCALATE_MIN_SAMPLES,
  HARD_ABOVE_MEDIAN,
  LATENCY_CHOICE_KINDS,
  LATENCY_PRODUCTION_KINDS,
  MEDIAN_MIN_SAMPLES,
  SELF_GRADED_WEIGHT,
  applySkillOutcomes,
  emptyChallengeState,
  latencyFlag,
  levelsOf,
  medianLatenciesByKind,
  medianLatency,
  recordOutcome,
  type LatencySample,
  type SkillOutcome,
} from './index';

describe('latencyFlag', () => {
  it('has the ADR 0008 §5 thresholds', () => {
    expect([EASY_BELOW_MEDIAN, HARD_ABOVE_MEDIAN, CHOICE_HARD_MS]).toEqual([0.5, 2.5, 12_000]);
    expect([...LATENCY_PRODUCTION_KINDS].sort()).toEqual(['listen_type', 'tile_build', 'type_ar', 'type_translit']);
    expect([...LATENCY_CHOICE_KINDS].sort()).toEqual(['fill_gap', 'listen_select', 'read_select', 'translate_select', 'what_would_you_say']);
  });

  it('easy: production kinds only, strictly below half the median', () => {
    for (const kind of LATENCY_PRODUCTION_KINDS) {
      expect(latencyFlag(kind, 499, 1000)).toBe('easy');
      expect(latencyFlag(kind, 500, 1000)).toBeUndefined();
    }
    for (const kind of LATENCY_CHOICE_KINDS) expect(latencyFlag(kind, 1, 1000)).toBeUndefined();
    expect(latencyFlag('speak', 1, 1000)).toBeUndefined();
    expect(latencyFlag('match_pairs', 1, 1000)).toBeUndefined();
  });

  it('slow: any kind strictly above 2.5 x the median', () => {
    const kinds: Exercise['kind'][] = ['type_ar', 'tile_build', 'translate_select', 'speak', 'match_pairs', 'tile_build_he'];
    for (const kind of kinds) {
      expect(latencyFlag(kind, 2501, 1000), kind).toBe('slow');
      expect(latencyFlag(kind, 2500, 1000), kind).toBeUndefined();
    }
  });

  it('slow: a choice kind after more than 12 s needs no median', () => {
    for (const kind of LATENCY_CHOICE_KINDS) {
      expect(latencyFlag(kind, 12_001)).toBe('slow');
      expect(latencyFlag(kind, 12_000)).toBeUndefined();
      expect(latencyFlag(kind, 12_001, 0)).toBe('slow');
      expect(latencyFlag(kind, 12_001, 100_000)).toBe('slow'); // the fixed limit holds even for a slow learner
    }
    expect(latencyFlag('type_ar', 60_000)).toBeUndefined();
  });

  it('ignores a median that is not usable, a dialogue, and bad timing', () => {
    expect(latencyFlag('type_ar', 1, 0)).toBeUndefined();
    expect(latencyFlag('type_ar', 1, -5)).toBeUndefined();
    expect(latencyFlag('type_ar', 1, Number.NaN)).toBeUndefined();
    expect(latencyFlag('dialogue', 1, 1000)).toBeUndefined();
    expect(latencyFlag('dialogue', 60_000, 1000)).toBeUndefined();
    expect(latencyFlag('translate_select', Number.NaN)).toBeUndefined();
    expect(latencyFlag('translate_select', -1, 1000)).toBeUndefined();
  });
});

describe('medianLatency', () => {
  it('is the middle value, or the mean of the two middle ones', () => {
    expect(medianLatency([3, 1, 2])).toBe(2);
    expect(medianLatency([4, 1, 3, 2])).toBe(2.5);
    expect(medianLatency([7])).toBe(7);
    expect(medianLatency([5, 5, 5, 100_000])).toBe(5);
  });

  it('is undefined for an empty or unusable history', () => {
    expect(medianLatency([])).toBeUndefined();
    expect(medianLatency([Number.NaN, -1])).toBeUndefined();
  });

  it('takes samples as well as numbers and does not reorder its input', () => {
    const history: LatencySample[] = [
      { kind: 'type_ar', ms: 900, firstTryCorrect: true },
      { kind: 'type_ar', ms: 100, firstTryCorrect: false },
      { kind: 'type_ar', ms: 500, firstTryCorrect: true },
    ];
    expect(medianLatency(history)).toBe(500);
    expect(history.map((h) => h.ms)).toEqual([900, 100, 500]);
  });
});

describe('medianLatenciesByKind', () => {
  const sample = (kind: Exercise['kind'], ms: number, firstTryCorrect = true): LatencySample => ({ kind, ms, firstTryCorrect });
  const many = (kind: Exercise['kind'], values: number[]) => values.map((ms) => sample(kind, ms));

  it('gives the median per kind and skips kinds with too few samples', () => {
    const history = [...many('type_ar', [1000, 3000, 2000, 4000, 5000]), ...many('tile_build', [1, 2, 3, 4])];
    expect(MEDIAN_MIN_SAMPLES).toBe(5);
    expect(medianLatenciesByKind(history)).toEqual({ type_ar: 3000 });
    expect(medianLatenciesByKind(history, { minSamples: 4 })).toEqual({ type_ar: 3000, tile_build: 2.5 });
  });

  it('uses first-try correct samples only, and never a dialogue', () => {
    const history = [
      ...many('type_ar', [1000, 1000, 1000, 1000, 1000]),
      sample('type_ar', 90_000, false),
      ...many('dialogue', [1, 1, 1, 1, 1]),
    ];
    expect(medianLatenciesByKind(history)).toEqual({ type_ar: 1000 });
  });

  it('looks at the most recent samples only', () => {
    const history = [...many('type_ar', [9000, 9000, 9000, 9000, 9000]), ...many('type_ar', [1000, 1000, 1000, 1000, 1000])];
    expect(medianLatenciesByKind(history, { window: 5 })).toEqual({ type_ar: 1000 });
    expect(medianLatenciesByKind(history)).toEqual({ type_ar: 5000 });
  });
});

describe('applySkillOutcomes', () => {
  const outcomes = (n: number, ok: boolean, skill: SkillOutcome['skill'] = 'production', weight = 1): SkillOutcome[] =>
    Array.from({ length: n }, () => ({ skill, firstTryCorrect: ok, weight }));

  it('folds the outcomes in order with recordOutcome', () => {
    const list: SkillOutcome[] = [
      { skill: 'production', firstTryCorrect: true, weight: 1 },
      { skill: 'speaking', firstTryCorrect: false, weight: SELF_GRADED_WEIGHT },
      { skill: 'production', firstTryCorrect: false, weight: 1 },
    ];
    let expected = emptyChallengeState();
    expected = recordOutcome(expected, 'production', true, { weight: 1 });
    expected = recordOutcome(expected, 'speaking', false, { weight: SELF_GRADED_WEIGHT });
    expected = recordOutcome(expected, 'production', false, { weight: 1 });
    expect(applySkillOutcomes(emptyChallengeState(), list, 'adaptive')).toEqual(expected);
    expect(applySkillOutcomes(emptyChallengeState(), list).speaking.window).toEqual([{ ok: false, w: 0.5 }]);
  });

  it('escalates a skill after enough first-try successes, and leaves the others alone', () => {
    const s = applySkillOutcomes(emptyChallengeState(), outcomes(ESCALATE_MIN_SAMPLES, true), 'adaptive');
    expect(levelsOf(s)).toEqual({ recognition: 0, production: 1, listening: 0, speaking: 0 });
  });

  it('gentle mode never leaves level 0', () => {
    const s = applySkillOutcomes(emptyChallengeState(), outcomes(ESCALATE_MIN_SAMPLES * 2, true), 'gentle');
    expect(levelsOf(s).production).toBe(0);
    expect(s.production.window.length).toBeGreaterThan(0);
  });

  it('is the identity for no outcomes and does not mutate its input', () => {
    const start = emptyChallengeState();
    expect(applySkillOutcomes(start, [], 'adaptive')).toBe(start);
    applySkillOutcomes(start, outcomes(3, true), 'adaptive');
    expect(start).toEqual(emptyChallengeState());
  });

  it('ignores an outcome with no weight', () => {
    const start = emptyChallengeState();
    expect(applySkillOutcomes(start, outcomes(3, true, 'speaking', 0), 'adaptive')).toEqual(start);
  });
});
