import { catchUpGate, catchUpLessons, lessonItemIds, type CatchUpGate, type PathState, type PathStep } from '@app/core';

import { getLesson, lexicon } from '../content';
import { getRepo, today } from './helpers';

/** What the catch-up gate reads (ADR 0023 §4). `introduced`: items whose intro card the learner saw (`deriveIntroduced`). */
export type CatchUpInput = { steps: readonly PathStep[]; path: PathState; introduced: ReadonlySet<string> };

const OPEN: CatchUpGate = { kind: 'open' };
let memo: { steps: CatchUpInput['steps']; path: PathState; introduced: CatchUpInput['introduced']; value: CatchUpGate } | undefined;

/**
 * The catch-up lesson Continue plays first because the next lesson uses one of its words, else open. Memoized on its
 * inputs: every path row and the Continue card ask on each render.
 */
export function catchUpGateState(state: CatchUpInput): CatchUpGate {
  if (memo && memo.steps === state.steps && memo.path === state.path && memo.introduced === state.introduced) return memo.value;
  const value = compute(state);
  memo = { steps: state.steps, path: state.path, introduced: state.introduced, value };
  return value;
}

function compute({ steps, path, introduced }: CatchUpInput): CatchUpGate {
  const ids = catchUpLessons(steps, path.newBefore);
  if (ids.length === 0) return OPEN;
  const next = steps[path.nextIndex];
  const lesson = next?.kind === 'lesson' ? getLesson(next.lessonId) : undefined;
  if (!lesson) return OPEN;
  return catchUpGate({
    catchUp: ids.map((lessonId) => ({ lessonId, newItems: getLesson(lessonId)?.newItems ?? [] })),
    needed: lessonItemIds(lesson, lexicon),
    introduced,
  });
}

/** The local day the learner closed the catch-up card ("לא היום"), per store: the card comes back the next day. */
const HIDDEN_DAY_KEY = 'catchUpHiddenDay';

export async function catchUpHiddenOn(now: Date): Promise<boolean> {
  return (await getRepo().getKv(HIDDEN_DAY_KEY)) === today(now);
}

export async function hideCatchUpToday(now: Date): Promise<void> {
  await getRepo().setKv(HIDDEN_DAY_KEY, today(now));
}
