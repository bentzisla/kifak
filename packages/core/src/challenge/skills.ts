import type { Exercise } from '@app/content-schema';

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
 * THE definition of a production exercise: the learner builds or types Arabic. Used by the XP bonus (first-try-correct
 * production exercises), the latency `easy` grade, the unit test's production pool and the test-out production share.
 *
 * `listen_type` (dictation) is in the set: the learner types Arabic. Its challenge SKILL is still `listening`
 * (`skillOf`): the challenge controller tracks and escalates what the exercise tests first, which is the ear, and
 * dictation is how a learner who finds listening easy is challenged further. `SkillOutcome.production` carries the
 * difference to whoever counts production.
 */
export const PRODUCTION_KINDS: ReadonlySet<Exercise['kind']> = new Set<Exercise['kind']>([
  'tile_build',
  'type_ar',
  'type_translit',
  'listen_type',
  // ADR 0017: the learner says Arabic from a Hebrew meaning, the exercise closest to the course's goal. Its skill is `speaking`.
  'say_he_to_ar',
]);

/** True for the kinds in `PRODUCTION_KINDS`. */
export function isProductionKind(kind: Exercise['kind']): boolean {
  return PRODUCTION_KINDS.has(kind);
}

const SKILL_OF_KIND = {
  read_select: 'recognition',
  translate_select: 'recognition',
  match_pairs: 'recognition',
  what_would_you_say: 'recognition',
  fill_gap: 'recognition',
  tile_build_he: 'recognition',
  tile_build: 'production',
  type_ar: 'production',
  type_translit: 'production',
  listen_select: 'listening',
  listen_type: 'listening',
  speak: 'speaking',
  say_he_to_ar: 'speaking',
  speak_respond: 'speaking',
} as const satisfies Partial<Record<Exercise['kind'], Skill>>;

/** The skill an exercise kind trains, or `undefined` for kinds that are not graded skill evidence. */
export function skillOf(kind: Exercise['kind']): Skill | undefined {
  return (SKILL_OF_KIND as Partial<Record<Exercise['kind'], Skill>>)[kind];
}
