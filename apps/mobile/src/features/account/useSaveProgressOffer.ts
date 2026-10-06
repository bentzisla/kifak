import { isCheckpointLessonId, isReviewLessonId } from '@app/core';
import { useEffect, useState } from 'react';

import { useAppStore } from '@/data';

import { shouldOfferSaveProgress } from './offer';
import { authStorage, useAccountStore } from './runtime';

/**
 * Whether the lesson-complete screen should send the learner to the "save your progress" offer instead of the path.
 * False in every build without accounts. It only reads state; the offer screen itself sets the "seen" flag.
 */
export function useSaveProgressOffer(lessonId: string | undefined): boolean {
  const status = useAccountStore((s) => s.status);
  const accountInitialized = useAccountStore((s) => s.initialized);
  const completedLessons = useAppStore((s) => Object.keys(s.lessonProgress).length);
  const [seen, setSeen] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void authStorage.promptSeen().then((v) => live && setSeen(v));
    return () => {
      live = false;
    };
  }, []);

  return shouldOfferSaveProgress({
    lessonId,
    isReview: lessonId !== undefined && isReviewLessonId(lessonId),
    isCheckpoint: lessonId !== undefined && isCheckpointLessonId(lessonId),
    status,
    accountInitialized,
    seen,
    completedLessons,
  });
}
