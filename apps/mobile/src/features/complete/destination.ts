import type { LineCefrLevel } from '@app/core';

import type { ReviewOrigin } from '@/data';

/** Where the Lesson Complete screen's "סיום" goes. */
export type CompleteDestination = '/learn' | '/account?from=first-lesson' | `/level-end/${LineCefrLevel}`;

/**
 * After a finished session: the "save your progress" offer first (a guest's very first lesson), then the level end of a
 * level the session closed (ADR 0036 §7, `levelEndOf`), else back to Today (`/learn`). Every session starts there since
 * the 2026-11 redesign: the path lessons and checkpoints through Continue or the path, the smart review from Today's
 * review card (it used to live on the Practice tab), the section refresh and a targeted review through Continue.
 * `reviewOrigin` is kept in the signature for the screens that still pass it.
 */
export function completeDestination(input: {
  isReview: boolean;
  reviewOrigin: ReviewOrigin;
  offerSave: boolean;
  levelEnd?: LineCefrLevel;
}): CompleteDestination {
  if (input.offerSave) return '/account?from=first-lesson';
  if (input.levelEnd) return `/level-end/${input.levelEnd}`;
  return '/learn';
}

/** ADR 0036 §7: the level end a session leads to: the level it closed (`SessionOutcome.levelClosed`), once per device. */
export function levelEndOf(levelClosed: LineCefrLevel | undefined, seen: readonly LineCefrLevel[]): LineCefrLevel | undefined {
  return levelClosed !== undefined && !seen.includes(levelClosed) ? levelClosed : undefined;
}
