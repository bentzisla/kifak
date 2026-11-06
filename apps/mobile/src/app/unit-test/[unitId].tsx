import { UNIT_TEST_PASS_SCORE, buildUnitTest, passesUnitTest, toLocalDay, type SessionSummary } from '@app/core';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';

import { course, deviceTimeZone, getUnit, useAppStore } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { recordAndHandOff } from '@/features/lesson/result';
import { SessionIntro } from '@/features/lesson/components/SessionIntro';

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
  // The mockup's "מבחן יחידה" intro, once; a retry from Lesson Complete goes straight in.
  const [started, setStarted] = useState(t !== undefined);

  const lesson = useMemo(
    () => (unit ? buildUnitTest(course, unit.id, `${toLocalDay(new Date(), deviceTimeZone())}|${unit.id}|${retry}`) : null),
    [unit, retry],
  );

  const onFinish = useCallback(
    async (summary: SessionSummary) => {
      if (!lesson || !unit) return;
      const now = new Date();
      // A failed save is said on Lesson Complete, with a retry (PLY-10).
      await recordAndHandOff(
        () => useAppStore.getState().recordTestOutResult({ kind: 'unittest', unitId: unit.id, result: summary, now }),
        (outcome) => ({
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
        }),
        'unit-test',
      );
      router.replace('/lesson-complete');
    },
    [lesson, unit],
  );

  // An unknown unit, or one with too few eligible exercises for a test: nothing to play here.
  if (!unit || !lesson) return <Redirect href="/" />;

  if (!started) {
    return (
      <SessionIntro
        title="מבחן יחידה"
        unitId={unit.id}
        hero
        testID="unit-test-intro"
        stats={[
          { value: String(lesson.exercises.length), label: 'שאלות' },
          { value: `${Math.round(UNIT_TEST_PASS_SCORE * 100)}%`, label: 'כדי לעבור' },
          { value: `~${Math.max(1, Math.round(lesson.exercises.length / 2))}`, label: 'דקות' },
        ]}
        note={'{עובר|עוברת}: כל שיעורי היחידה מסומנים כהושלמו. {לא עובר|לא עוברת}: לא קורה כלום, ממשיכים מאותו מקום, ורואים אילו נושאים כדאי לחזק.'}
        startLabel="להתחיל את המבחן"
        startTestID="unit-test-start"
        onStart={() => setStarted(true)}
      />
    );
  }

  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={-1} onFinish={onFinish} />;
}
