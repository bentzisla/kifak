/*
 * The one-time "save your progress" offer after the learner's first completed lesson (docs/screens/account.md §2).
 * Pure: the lesson-complete screen supplies the facts.
 */

export type OfferFacts = {
  /** The lesson that was just completed. */
  lessonId: string | undefined;
  isReview: boolean;
  isCheckpoint: boolean;
  /** `AccountStatus` of the account store. Only a guest (signed-out) is offered an account. */
  status: string;
  /** The account store has read the local state (so `status` is real). */
  accountInitialized: boolean;
  /** The flag in the account tokens module: the offer has been shown on this device. undefined while it is read. */
  seen: boolean | undefined;
  /** Lessons completed so far, including the one just finished. */
  completedLessons: number;
};

/**
 * True for exactly one moment per device: the first completed lesson, for a guest, on a build with accounts, if the
 * offer was not shown before. An existing install that updates to this version has several completed lessons by the
 * time it first reaches this screen, so it is never nagged: it finds the account in Profile.
 */
export function shouldOfferSaveProgress(f: OfferFacts): boolean {
  if (!f.lessonId || f.isReview || f.isCheckpoint) return false;
  if (!f.accountInitialized || f.status !== 'signed-out') return false;
  if (f.seen !== false) return false; // already shown, or not known yet (do not guess)
  return f.completedLessons <= 1;
}
