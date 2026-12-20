import { accuracyBandLineHe, accuracyBandOf, type ChallengeMode } from '@app/core';

import { AppText } from '@/ui';

/*
 * The line that frames a lesson's accuracy (ADR 0016 §3) on the Lesson Complete screen. The picking is pure
 * (`packages/core/src/progress/lessonRecap.ts`); this only renders it. The sentence the learner can say and the items
 * worth another look are rows of `LessonSummary` since the one-page end (2026-12-19), and the review end is that page too.
 */

/** One line under the stats that says what the accuracy means for learning (the weekly report's band, ADR 0008 §4). */
export function AccuracyBandLine({ accuracy, mode }: { accuracy: number; mode: ChallengeMode }) {
  return (
    <AppText variant="heSmall" color="textSecondary" testID="complete-accuracy-band" style={{ textAlign: 'center' }}>
      {accuracyBandLineHe(accuracyBandOf(accuracy), mode)}
    </AppText>
  );
}
