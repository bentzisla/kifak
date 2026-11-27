import { catchUpGate, catchUpLessons, lessonItemIds, type CatchUpGate, type PathState, type PathStep } from '@app/core';

import { getLesson, lexicon } from '../content';

/** What the catch-up gate reads (ADR 0023 §4). `introduced`: items whose intro card the learner saw (`deriveIntroduced`). */
export type CatchUpInput = { steps: readonly PathStep[]; path: PathState; introduced: ReadonlySet<string> };

const OPEN: CatchUpGate = { kind: 'open' };
let memo: { steps: CatchUpInput['steps']; path: PathState; introduced: CatchUpInput['introduced']; value: CatchUpGate } | undefined;

/**
 * The catch-up lesson Continue plays first, else open: the one whose words the next lesson uses (ADR 0023 §4), else the
 * first open catch-up lesson in path order, words or not (Ben, 2026-11-15: Today must make him do them, not suggest
 * them). Memoized on its inputs: every path row and the Continue card ask on each render.
 */
export function catchUpGateState(state: CatchUpInput): CatchUpGate {
  if (memo && memo.steps === state.steps && memo.path === state.path && memo.introduced === state.introduced) return memo.value;
  const value = compute(state);
  memo = { steps: state.steps, path: state.path, introduced: state.introduced, value };
  return value;
}

function compute({ steps, path, introduced }: CatchUpInput): CatchUpGate {
  const ids = openCatchUpLessons(steps, path);
  if (ids.length === 0) return OPEN;
  const next = steps[path.nextIndex];
  const lesson = next?.kind === 'lesson' ? getLesson(next.lessonId) : undefined;
  if (lesson) {
    const needed = catchUpGate({
      catchUp: ids.map((lessonId) => ({ lessonId, newItems: getLesson(lessonId)?.newItems ?? [] })),
      needed: lessonItemIds(lesson, lexicon),
      introduced,
    });
    if (needed.kind === 'catchUp') return needed;
  }
  return { kind: 'catchUp', lessonId: ids[0]! };
}

/**
 * The catch-up lessons the level count uses: those that teach words (`newItems`), in path order. A lesson added behind
 * the learner that teaches none (a story or grammar lesson) never holds the level back (ADR 0023 §5).
 */
export function wordCatchUpLessons(steps: readonly PathStep[], path: PathState): string[] {
  return catchUpLessons(steps, path.newBefore).filter((id) => (getLesson(id)?.newItems.length ?? 0) > 0);
}

/**
 * The catch-up lessons Continue plays first (`catchUpGateState`), the path's "לשיעור ההשלמה" button and the "next catch-up lesson" offer push: every
 * lesson behind the frontier the learner never completed, in path order, words or not. Ben, 2026-11-12: once the word
 * catch-up lessons were done, the story and grammar lessons left behind (u09.l9, u13.l6, u16.l7 …) were marked new on
 * the path only, and he had to hunt for them (ADR 0023 §3 as amended).
 */
export function openCatchUpLessons(steps: readonly PathStep[], path: PathState): string[] {
  return catchUpLessons(steps, path.newBefore).filter((id) => getLesson(id) !== undefined);
}
