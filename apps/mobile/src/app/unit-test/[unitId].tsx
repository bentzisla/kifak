import { buildUnitTest, passesUnitTest, toLocalDay, type SessionSummary } from '@app/core';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo } from 'react';

import { course, deviceTimeZone, getUnit, useAppStore, type SessionOutcome } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { useLastResult } from '@/features/lesson/result';

/**
 * `/unit-test/<unitId>`: the unit test of the "jump ahead" offer (ADR 0008 §6): twelve authored exercises from the unit's
 * lessons, played silently as they are written (the store gives a unit test no warm-up and no challenge options). The
 * draw is seeded by the local day and the unit, so reopening it the same day shows the same test; `?t=` (the retry button)
 * changes the seed. Passing (85%) marks the unit's remaining lessons completed; the result is recorded by
 * `recordTestOutResult`, and Lesson Complete reports it.
 */
export default function UnitTestRoute() {
  const { unitId, t } = useLocalSearchParams<{ unitId: string; t?: string }>();
  const unit = unitId ? getUnit(String(unitId)) : undefined;
  const retry = t === undefined ? '' : String(t);

  const lesson = useMemo(
    () => (unit ? buildUnitTest(course, unit.id, `${toLocalDay(new Date(), deviceTimeZone())}|${unit.id}|${retry}`) : null),
    [unit, retry],
  );

  const onFinish = useCallback(
    async (summary: SessionSummary) => {
      if (!lesson || !unit) return;
      let outcome: SessionOutcome | undefined;
      try {
        outcome = await useAppStore.getState().recordTestOutResult({ kind: 'unittest', unitId: unit.id, result: summary, now: new Date() });
      } catch (e) {
        console.warn('[unit-test] could not persist the result', e);
      }
      useLastResult.getState().set({
        lessonId: lesson.id,
        summary,
        stepIndex: -1,
        outcome,
        testOut: {
          kind: 'unittest',
          unitId: unit.id,
          passed: outcome?.testOut?.passed ?? passesUnitTest(summary.accuracy),
          completedLessons: outcome?.testOut?.completedLessons ?? 0,
        },
      });
      router.replace('/lesson-complete');
    },
    [lesson, unit],
  );

  // An unknown unit, or one with too few eligible exercises for a test: nothing to play here.
  if (!unit || !lesson) return <Redirect href="/" />;

  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={-1} onFinish={onFinish} />;
}
