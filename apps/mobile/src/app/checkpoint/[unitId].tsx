import { checkpointLesson, type SessionSummary } from '@app/core';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { getUnit, useAppStore, type SessionOutcome } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { useLastResult } from '@/features/lesson/result';
import { AppText, Button, Card, Screen, useTheme } from '@/ui';

/** `/checkpoint/<unitId>`: intro (prompt + rubric), then the unit's speaking challenge as a synthetic dialogue lesson. */
export default function CheckpointRoute() {
  const { unitId } = useLocalSearchParams<{ unitId: string }>();
  const { theme } = useTheme();
  const steps = useAppStore((s) => s.steps);
  const [started, setStarted] = useState(false);

  const unit = unitId ? getUnit(String(unitId)) : undefined;
  const lesson = useMemo(() => (unit ? checkpointLesson(unit) : undefined), [unit]);
  const stepIndex = steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === unit?.id);

  const onFinish = useCallback(
    async (summary: SessionSummary) => {
      if (!lesson) return;
      const now = new Date();
      let outcome: SessionOutcome | undefined;
      try {
        outcome = await useAppStore.getState().recordCheckpointResult({ unitId: unit!.id, stepIndex, result: summary, now });
      } catch (e) {
        console.warn('[checkpoint] could not persist the result', e);
      }
      useLastResult.getState().set({ lessonId: lesson.id, summary, stepIndex, outcome });
      router.replace('/lesson-complete');
    },
    [lesson, unit, stepIndex],
  );

  if (!unit || !lesson || !unit.checkpoint) {
    return (
      <Screen>
        <AppText variant="heH2" style={{ textAlign: 'center', marginTop: 80 }}>
          נקודת הביקורת לא נמצאה
        </AppText>
        <Button title="חזרה" onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn'))} />
      </Screen>
    );
  }

  if (started) return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={stepIndex} onFinish={onFinish} />;

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }}>
        <AppText variant="heH1" testID="checkpoint-title">{`נקודת ביקורת: ${unit.titleHe}`}</AppText>
        <Card variant="soft" style={{ gap: theme.space.s2 }}>
          <AppText variant="heBody" testID="checkpoint-prompt">{unit.checkpoint.promptHe}</AppText>
        </Card>
        <View style={{ gap: theme.space.s3 }} testID="checkpoint-rubric">
          <AppText variant="heH3">מה בודקים</AppText>
          {unit.checkpoint.rubricHe.map((r, i) => (
            <AppText key={i} variant="heBody">{`☐ ${r}`}</AppText>
          ))}
        </View>
        <Button testID="checkpoint-start" title="מתחילים" onPress={() => setStarted(true)} fullWidth />
        <Button
          title="חזרה"
          variant="secondary"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/learn'))}
          fullWidth
        />
      </View>
    </Screen>
  );
}
