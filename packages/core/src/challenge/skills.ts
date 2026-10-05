import type { Exercise } from '@app/content-schema';

/**
 * The four skills the challenge controller tracks separately (ADR 0008 §4).
 * - recognition: pick or match an option
 * - production: build or type Arabic
 * - listening: listen_* kinds
 * - speaking: speak* kinds (self-graded speaking is recorded at half weight by the caller)
 */
export type Skill = 'recognition' | 'production' | 'listening' | 'speaking';

export const SKILLS: readonly Skill[] = ['recognition', 'production', 'listening', 'speaking'];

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
  speak_respond: 'speaking',
} as const satisfies Partial<Record<Exercise['kind'], Skill>>;

/** The skill an exercise kind trains, or `undefined` for kinds that are not graded skill evidence. */
export function skillOf(kind: Exercise['kind']): Skill | undefined {
  return (SKILL_OF_KIND as Partial<Record<Exercise['kind'], Skill>>)[kind];
}
