import type { ReviewOrigin } from '@/data';

/** Where the Lesson Complete screen's "סיום" goes. */
export type CompleteDestination = '/learn' | '/practice' | '/account?from=first-lesson';

/**
 * After a finished session: the "save your progress" offer first (a guest's very first lesson), else back to where
 * the session was started. A path lesson or checkpoint came from Learn. A review goes back to where it was started
 * from (`reviewOrigin`): the Practice tab for a smart review, Learn for a targeted review after a failed checkpoint
 * and for the section refresh (ADR 0009 §3), whose Continue now opens the next section.
 */
export function completeDestination(input: { isReview: boolean; reviewOrigin: ReviewOrigin; offerSave: boolean }): CompleteDestination {
  if (input.offerSave) return '/account?from=first-lesson';
  if (!input.isReview) return '/learn';
  return input.reviewOrigin.kind === 'practice' ? '/practice' : '/learn';
}
