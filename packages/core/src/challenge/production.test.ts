import { describe, expect, it } from 'vitest';
import type { Exercise } from '@app/content-schema';
import { LATENCY_PRODUCTION_KINDS } from './latency';
import { PRODUCTION_KINDS, SKILLS, isProductionKind, skillOf } from './skills';
import { productionGradedOf } from '../progress/testout';

/** One definition of "production" (audit C12): every counter reads `PRODUCTION_KINDS`. */
describe('production kinds', () => {
  it('are the kinds where the learner builds, types or says Arabic from a meaning, dictation included', () => {
    expect([...PRODUCTION_KINDS].sort()).toEqual(['listen_type', 'say_he_to_ar', 'tile_build', 'type_ar', 'type_translit']);
    // ADR 0017 §3: `say_he_to_ar` is production but never graded by latency (recognition time is not the learner's time).
    expect([...LATENCY_PRODUCTION_KINDS].sort()).toEqual(['listen_type', 'tile_build', 'type_ar', 'type_translit']);
    expect(isProductionKind('say_he_to_ar')).toBe(true);
    expect(isProductionKind('type_ar')).toBe(true);
    expect(isProductionKind('listen_select')).toBe(false);
    expect(isProductionKind('speak')).toBe(false);
  });

  it('agree with the challenge skills: production kinds train production, except dictation (listening) and say_he_to_ar (speaking)', () => {
    for (const kind of PRODUCTION_KINDS) {
      const expected = kind === 'listen_type' ? 'listening' : kind === 'say_he_to_ar' ? 'speaking' : 'production';
      expect(skillOf(kind as Exercise['kind'])).toBe(expected);
    }
    // No other kind trains the production skill.
    const kinds: Exercise['kind'][] = ['read_select', 'translate_select', 'match_pairs', 'what_would_you_say', 'fill_gap', 'tile_build_he', 'listen_select', 'speak', 'speak_respond'];
    for (const kind of kinds) expect(skillOf(kind) === 'production').toBe(false);
    expect(SKILLS).toContain('production');
  });

  it('test-out counts a dictation outcome as production through the flag, and falls back to the skill without it', () => {
    const base = { firstTryCorrect: true, weight: 1 };
    expect(
      productionGradedOf({
        skillOutcomes: [
          { ...base, skill: 'listening', production: true },
          { ...base, skill: 'listening' },
          { ...base, skill: 'production' },
          { ...base, skill: 'production', production: false },
          { ...base, skill: 'recognition' },
        ],
      }),
    ).toBe(2);
  });
});
