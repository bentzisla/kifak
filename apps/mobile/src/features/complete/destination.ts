import type { ReviewOrigin } from '@/data';

/** Where the Lesson Complete screen's "סיום" goes. */
export type CompleteDestination = '/learn' | '/account?from=first-lesson';

/**
 * After a finished session: the "save your progress" offer first (a guest's very first lesson), else back to Today
 * (`/learn`). Every session starts there since the 2026-11 redesign: the path lessons and checkpoints through Continue or
 * the path, the smart review from Today's review card (it used to live on the Practice tab), the section refresh and a
 * targeted review through Continue. `reviewOrigin` is kept in the signature for the screens that still pass it.
 */
export function completeDestination(input: { isReview: boolean; reviewOrigin: ReviewOrigin; offerSave: boolean }): CompleteDestination {
  if (input.offerSave) return '/account?from=first-lesson';
  return '/learn';
}
