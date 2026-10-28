import type { Exercise } from '@app/content-schema';
import { kindTraits, kindsWhere } from '../engine/kinds';

/**
 * The four skills the challenge controller tracks separately (ADR 0008 §4).
 * - recognition: pick or match an option
 * - production: build or type Arabic
 * - listening: listen_* kinds
 * - speaking: speak*, say_he_to_ar (self-graded speaking is recorded at half weight by the caller)
 */
export type Skill = 'recognition' | 'production' | 'listening' | 'speaking';

export const SKILLS: readonly Skill[] = ['recognition', 'production', 'listening', 'speaking'];

/**
 * The production exercises (`production` in `KIND_TRAITS`, engine/kinds.ts): the learner builds or types Arabic. Used by the XP bonus (first-try-correct
 * production exercises), the latency `easy` grade, the unit test's production pool and the test-out production share.
 *
 * `listen_type` (dictation) is in the set: the learner types Arabic. Its challenge SKILL is still `listening`
 * (`skillOf`): the challenge controller tracks and escalates what the exercise tests first, which is the ear, and
 * dictation is how a learner who finds listening easy is challenged further. `SkillOutcome.production` carries the
 * difference to whoever counts production.
 */
export const PRODUCTION_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('production');

/** True for the kinds in `PRODUCTION_KINDS`. */
export function isProductionKind(kind: Exercise['kind']): boolean {
  return PRODUCTION_KINDS.has(kind);
}

/** The skill an exercise kind trains, or `undefined` for kinds that are not graded skill evidence (`KIND_TRAITS`). */
export function skillOf(kind: Exercise['kind']): Skill | undefined {
  return kindTraits(kind).skill ?? undefined;
}
