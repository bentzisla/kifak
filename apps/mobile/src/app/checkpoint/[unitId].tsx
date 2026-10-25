import { checkpointLesson, passesCheckpoint, type SessionSummary } from '@app/core';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { gateBeforeStep, getUnit, useAppStore, type SessionOutcome } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { rubricWithoutArabic } from '@/features/checkpoint/rubric';
import { recordAndHandOff } from '@/features/lesson/result';
import { AppText, Button, Card, Screen, useTheme } from '@/ui';

/**
 * `/checkpoint/<unitId>`: intro (prompt + rubric), then the unit's speaking challenge as a synthetic dialogue lesson.
 * With `?testOut=1` (the "jump ahead" offer of Lesson Complete, ADR 0008 §6) the result is recorded as a test-out: passing
 * also marks the unit's remaining lessons completed. As the current step it waits for the section refresh like it does
 * on the Learn screen (ADR 0009 §3), so a link cannot open the next section around it.
 */
export default function CheckpointRoute() {
  const { unitId, testOut: testOutParam } = useLocalSearchParams<{ unitId: string; testOut?: string }>();
  const testOut = testOutParam === '1';
  const { theme } = useTheme();
  const steps = useAppStore((s) => s.steps);
  const [started, setStarted] = useState(false);

  const unit = unitId ? getUnit(String(unitId)) : undefined;
  const lesson = useMemo(() => (unit ? checkpointLesson(unit) : undefined), [unit]);
  const stepIndex = steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === unit?.id);
  // Decided once, when the route opens (audit PLY-01): a gate that turns while the learner plays never throws the checkpoint away.
  const [refreshFirst] = useState(() => gateBeforeStep(useAppStore.getState(), stepIndex, new Date(), 'checkpoint'));

  const onFinish = useCallback(
    async (summary: SessionSummary) => {
      if (!lesson) return;
      const now = new Date();
      // A failed save is said on Lesson Complete, with a retry (PLY-10).
      await recordAndHandOff(
        (): Promise<SessionOutcome> =>
          testOut
            ? useAppStore.getState().recordTestOutResult({ kind: 'checkpoint', unitId: unit!.id, result: summary, now })
            : useAppStore.getState().recordCheckpointResult({ unitId: unit!.id, stepIndex, result: summary, now }),
        (outcome) => ({
          lessonId: lesson.id,
          summary,
          stepIndex,
          outcome,
          ...(testOut
            ? {
                testOut: {
                  kind: 'checkpoint' as const,
                  unitId: unit!.id,
                  passed: outcome?.testOut?.passed ?? (summary.checkpoint?.passed ?? passesCheckpoint(summary.accuracy)),
                  completedLessons: outcome?.testOut?.completedLessons ?? 0,
                },
              }
            : {}),
        }),
        'checkpoint',
      );
      router.replace('/lesson-complete');
    },
    [lesson, unit, stepIndex, testOut],
  );

  if (!unit || !lesson || !unit.checkpoint) {
    return (
      <Screen>
        <AppText variant="heH2" style={{ textAlign: 'center', marginTop: 80 }}>
          נקודת הביקורת לא נמצאה
        </AppText>
        <Button title="אחורה" onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />
      </Screen>
    );
  }

  if (refreshFirst) return <Redirect href="/learn" />;

  if (started) return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={stepIndex} onFinish={onFinish} />;

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }}>
        <AppText variant="heH1" testID="checkpoint-title">{`נקודת ביקורת: ${unit.titleHe}`}</AppText>
        {testOut ? (
          <AppText variant="heBody" color="textSecondary" testID="checkpoint-testout-note">
            {'{אם תעבור|אם תעברי}, השיעורים שנשארו ביחידה יסומנו כהושלמו.'}
          </AppText>
        ) : null}
        <Card variant="soft" style={{ gap: theme.space.s2 }}>
          <AppText variant="heBody" testID="checkpoint-prompt">{unit.checkpoint.promptHe}</AppText>
        </Card>
        {/* Plain rows with hairlines: a typed "☐" looked like a box to tick (vibe-coded audit, finding 13). */}
        <View testID="checkpoint-rubric">
          <AppText variant="heH3" style={{ marginBottom: theme.space.s2 }}>{'מה {תצטרך|תצטרכי} להגיד, מהזיכרון'}</AppText>
          {unit.checkpoint.rubricHe.map((r, i) => (
            <AppText
              key={i}
              variant="heBody"
              style={{ paddingVertical: theme.space.s3, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.colors.border }}
            >
              {rubricWithoutArabic(r)}
            </AppText>
          ))}
        </View>
        <Button testID="checkpoint-start" title="התחלה" onPress={() => setStarted(true)} fullWidth />
        <Button
          title="אחורה"
          variant="secondary"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn'))}
          fullWidth
        />
      </View>
    </Screen>
  );
}
