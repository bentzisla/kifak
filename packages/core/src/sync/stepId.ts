import type { PathStep } from '../progress/path';
import type { StepId } from './types';

export type ParsedStepId = PathStep | { kind: 'unittest'; unitId: string };

/** `{lesson u01.l3}` → `'lesson:u01.l3'`, `{checkpoint u05}` → `'checkpoint:u05'`. */
export function stepIdOf(step: PathStep): StepId {
  return step.kind === 'lesson' ? `lesson:${step.lessonId}` : `checkpoint:${step.unitId}`;
}

/**
 * Inverse of `stepIdOf`, plus `'unittest:u12'` (a test-out that is not a step of the guided path).
 * `undefined` for anything else, so a newer app's step kinds are skipped instead of crashing an older one.
 */
export function parseStepId(id: StepId): ParsedStepId | undefined {
  const m = /^(lesson|checkpoint|unittest):([^:\s]+)$/.exec(id);
  if (!m) return undefined;
  const value = m[2]!;
  switch (m[1]) {
    case 'lesson':
      return { kind: 'lesson', lessonId: value };
    case 'checkpoint':
      return { kind: 'checkpoint', unitId: value };
    default:
      return { kind: 'unittest', unitId: value };
  }
}
