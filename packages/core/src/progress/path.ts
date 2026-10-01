export type PathStep =
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'checkpoint'; unitId: string };

/** Single index into the linear path (ADR 0003). */
export type PathState = { nextIndex: number };
export type StepStatus = 'done' | 'current' | 'locked';

/** ADR 0003: Continue starts a review once this many items are due. */
export const REVIEW_DUE_THRESHOLD = 10;

export type ContinueAction =
  | { kind: 'review' }
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'checkpoint'; unitId: string }
  | { kind: 'finished' };

export function stepStatus(state: PathState, index: number): StepStatus {
  if (index < state.nextIndex) return 'done';
  return index === state.nextIndex ? 'current' : 'locked';
}

/** Advances only when `index` is the current step; replaying done steps changes nothing. */
export function completeStep(state: PathState, index: number, path: readonly PathStep[]): PathState {
  if (index !== state.nextIndex || index >= path.length) return state;
  return { nextIndex: index + 1 };
}

export function continueAction(input: {
  path: readonly PathStep[];
  state: PathState;
  dueReviewCount: number;
}): ContinueAction {
  const { path, state, dueReviewCount } = input;
  if (dueReviewCount >= REVIEW_DUE_THRESHOLD) return { kind: 'review' };
  const step = path[state.nextIndex];
  if (!step) return { kind: 'finished' };
  return step.kind === 'lesson'
    ? { kind: 'lesson', lessonId: step.lessonId }
    : { kind: 'checkpoint', unitId: step.unitId };
}
