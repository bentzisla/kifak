import type { Lesson, LexiconItem } from '@app/content-schema';

import { testedItems } from '../engine/answers';
import { LEVELS, levelPosition, type LevelSection } from './level';
import { unitIdOfLessonId, type PathStep } from './path';

/**
 * Catch-up lessons (ADR 0023): lessons a content update put behind the learner's frontier and that they never
 * completed (`derivePath`'s `newBefore`), in path order. Checkpoints behind the frontier are not catch-up.
 */
export function catchUpLessons(steps: readonly PathStep[], newBefore: readonly number[] | undefined): string[] {
  const out: string[] = [];
  for (const i of newBefore ?? []) {
    const step = steps[i];
    if (step?.kind === 'lesson') out.push(step.lessonId);
  }
  return out;
}

/** The items a lesson uses as known or teaches: its `newItems`, `reviewItems` and every item its exercises test. */
export function lessonItemIds(lesson: Pick<Lesson, 'newItems' | 'reviewItems' | 'exercises'>, lexicon: Record<string, LexiconItem>): Set<string> {
  const out = new Set<string>([...lesson.newItems, ...lesson.reviewItems]);
  for (const ex of lesson.exercises) for (const id of testedItems(ex, lexicon)) out.add(id);
  return out;
}

export type CatchUpGate = { kind: 'open' } | { kind: 'catchUp'; lessonId: string };

/**
 * ADR 0023 §4: the catch-up lesson Continue plays first because the next lesson uses one of its words (`needed`, the
 * next lesson's `lessonItemIds`), else open. `catchUp` is in path order with each lesson's `newItems`; the first one
 * that teaches a needed item wins. Items the learner already met elsewhere (`introduced`) never close the gate.
 */
export function catchUpGate(input: {
  catchUp: readonly { lessonId: string; newItems: readonly string[] }[];
  needed: ReadonlySet<string>;
  introduced: ReadonlySet<string>;
}): CatchUpGate {
  for (const l of input.catchUp) {
    if (l.newItems.some((id) => input.needed.has(id) && !input.introduced.has(id))) return { kind: 'catchUp', lessonId: l.lessonId };
  }
  return { kind: 'open' };
}

/**
 * The last unit of the section that completes each level (ADR 0022 §2; `content/reference/level-vocab.yaml` `levels`).
 * B1+ (Section 6) is a band inside B1 on the app's scale, so it has no entry.
 */
export const LEVEL_LAST_UNIT: Readonly<Record<string, string>> = { A1: 'u16', A2: 'u24', B1: 'u42', B2: 'u62' };

/**
 * ADR 0023 §5: the index in `LEVELS` the learner may not reach while these catch-up lessons are unplayed: the lowest level
 * whose last unit is at or after one of their units. Undefined when nothing caps the level.
 */
export function catchUpLevelCap(catchUpLessonIds: readonly string[]): number | undefined {
  let cap: number | undefined;
  for (const id of catchUpLessonIds) {
    const unit = unitIdOfLessonId(id);
    if (!unit) continue;
    const level = LEVELS.findIndex((lv) => LEVEL_LAST_UNIT[lv] !== undefined && LEVEL_LAST_UNIT[lv]! >= unit);
    if (level >= 0 && (cap === undefined || level < cap)) cap = level;
  }
  return cap;
}

/**
 * The completed-lesson count to show while `cap` holds: the largest count up to `completedLessons` whose position on
 * the scale (`levelPosition`) stays below level `cap`. Passing it to `levelEstimate` keeps the level, the bar and a
 * friend's view of it below that level. Unchanged without a cap.
 *
 * ADR 0023 §5 as amended 2026-11-09 (Ben's report: B1 fell to Pre-A1 when the u01-u12 catch-up lessons came): open
 * catch-up lessons hold the level back by one level at most. The cap is never lower than the level the completed lessons
 * reach, so a learner at B1 shows the top of A2, not the bottom of the scale.
 */
export function cappedCompletedLessons(sections: readonly LevelSection[], completedLessons: number, cap: number | undefined): number {
  if (cap === undefined) return completedLessons;
  let n = Math.max(0, completedLessons);
  const floor = Math.max(cap, Math.floor(levelPosition(sections, n)));
  while (n > 0 && levelPosition(sections, n) >= floor) n--;
  return n;
}

/**
 * Words added to a lesson after the learner played it (bug hunt 2026-11-29): the `newItems` of `played` lessons (in their
 * order) that have no card and were never introduced. A catch-up lesson (ADR 0023) covers a lesson added behind the
 * frontier, not a word added to a lesson already played: no lesson teaches it again and a review only picks cards, so it
 * was never learned (41 such words in Ben's u02-u12). A review re-teaches a few of them with their intro card.
 */
export function missedItems(
  played: readonly Pick<Lesson, 'newItems'>[],
  hasCard: (itemId: string) => boolean,
  introduced: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const lesson of played) {
    for (const id of lesson.newItems) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (!hasCard(id) && !introduced.has(id)) out.push(id);
    }
  }
  return out;
}

/**
 * Items the learner met in a played lesson without that lesson teaching them: its `reviewItems` and the items its exercises
 * test, minus its own `newItems`. A missed word (`missedItems`) found here was seen elsewhere (محطّة taught in u05.l2 after
 * the learner played it, then used in u13): its intro card is a reminder, not a new word (Ben's report 2026-12-09).
 */
export function metItems(played: readonly Pick<Lesson, 'newItems' | 'reviewItems' | 'exercises'>[], lexicon: Record<string, LexiconItem>): Set<string> {
  const out = new Set<string>();
  for (const lesson of played) {
    const own = new Set(lesson.newItems);
    for (const id of lessonItemIds(lesson, lexicon)) if (!own.has(id)) out.add(id);
  }
  return out;
}
