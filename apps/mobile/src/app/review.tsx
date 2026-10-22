import { reviewXpV2, type SessionSummary } from '@app/core';
import { router } from 'expo-router';
import { useCallback } from 'react';

import { useAppStore, type SessionOutcome } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { useLastResult } from '@/features/lesson/result';
import { AppText, Button, Screen } from '@/ui';

/**
 * `/review`: plays the synthetic review lesson built by `startReview` (Practice tab or Learn "Continue").
 * The lesson is built by the caller of this route; here it is read from the store (built on demand if absent).
 */
export default function ReviewRoute() {
  const lesson = useAppStore((s) => s.reviewLesson);

  const onFinish = useCallback(async (summary: SessionSummary) => {
    const result = {
      ...summary,
      xp: reviewXpV2({ itemsReviewed: new Set(summary.itemGrades.map((g) => g.itemId)).size, accuracy: summary.accuracy }),
      newItemsLearned: [],
    };
    const now = new Date();
    if (lesson) {
      let outcome: SessionOutcome | undefined;
      try {
        outcome = await useAppStore.getState().recordReviewResult({ lessonId: lesson.id, result, now });
      } catch (e) {
        console.warn('[review] could not persist the result', e);
      }
      useLastResult.getState().set({ lessonId: lesson.id, summary: result, stepIndex: -1, outcome });
    }
    router.replace('/lesson-complete');
  }, [lesson]);

  if (!lesson) {
    return (
      <Screen>
        <AppText variant="heH2" style={{ textAlign: 'center', marginTop: 80 }}>
          אין מה לחזור עליו כרגע
        </AppText>
        <Button title="אחורה" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }

  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={-1} onFinish={onFinish} />;
}
