import type { Lesson, Unit } from '@app/content-schema';

export const CHECKPOINT_LESSON_PREFIX = 'checkpoint.';

export function checkpointLessonId(unitId: string): string {
  return `${CHECKPOINT_LESSON_PREFIX}${unitId}`;
}

export function isCheckpointLessonId(id: string): boolean {
  return id.startsWith(CHECKPOINT_LESSON_PREFIX);
}

/**
 * The unit's speaking challenge as a synthetic lesson (ADR 0003): one `dialogue` exercise from `checkpoint.turns`.
 * A `speak` turn with a `hintHe` becomes a `say` line (ADR 0021 §4, amended 2026-10-25): the learner answers the
 * situation from memory instead of reading the Arabic aloud, and with speaking off types it, so the checkpoint is still
 * assessed. Returns undefined when the unit has no checkpoint.
 */
export function checkpointLesson(unit: Pick<Unit, 'id' | 'checkpoint' | 'newItems'>): Lesson | undefined {
  if (!unit.checkpoint) return undefined;
  return {
    id: checkpointLessonId(unit.id),
    type: 'real_life',
    newItems: [],
    reviewItems: [...unit.newItems],
    exercises: [{ kind: 'dialogue', lines: unit.checkpoint.turns.map((l) => (l.speaker === 'user' && l.userTask === 'speak' && l.hintHe ? { ...l, userTask: 'say' as const } : l)) }],
  };
}
