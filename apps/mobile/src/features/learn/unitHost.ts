import type { Lesson } from '@app/content-schema';

type Line = { speaker: string };

/**
 * The character who hosts a unit on its path cover (docs/plans/2026-11-redesign.md §4, stage 2): the one who speaks most
 * in the unit's dialogues, stories and checkpoint, among those with art. Ties go to whoever spoke first. Undefined when
 * no character with art speaks (the cover then shows no figure).
 */
export function unitHost(
  lessons: readonly (Lesson | undefined)[],
  checkpointTurns: readonly Line[] | undefined,
  hasArt: (id: string) => boolean,
): string | undefined {
  const count = new Map<string, number>();
  const add = (lines: readonly Line[]) => {
    for (const l of lines) {
      if (l.speaker === 'user' || l.speaker === 'narrator' || !hasArt(l.speaker)) continue;
      count.set(l.speaker, (count.get(l.speaker) ?? 0) + 1);
    }
  };
  for (const lesson of lessons) {
    for (const ex of lesson?.exercises ?? []) {
      if (ex.kind === 'dialogue' || ex.kind === 'story') add(ex.lines);
    }
  }
  if (checkpointTurns) add(checkpointTurns);
  let best: string | undefined;
  let most = 0;
  for (const [id, n] of count) {
    if (n > most) {
      best = id;
      most = n;
    }
  }
  return best;
}
