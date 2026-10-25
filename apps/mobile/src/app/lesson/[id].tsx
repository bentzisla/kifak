import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { getLesson, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { AppText, Button, Screen } from '@/ui';

/**
 * `/lesson/<lessonId>?step=<path step index>` (lesson id like "u01.l1"). The current step waits for the section refresh
 * like it does on the Learn screen (ADR 0009 §3), so a link cannot open the next section around it.
 */
export default function LessonRoute() {
  const { id, step } = useLocalSearchParams<{ id: string; step?: string }>();
  const steps = useAppStore((s) => s.steps);
  const lesson = id ? getLesson(String(id)) : undefined;
  const parsed = step === undefined ? NaN : Number.parseInt(String(step), 10);
  const fromPath = steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === lesson?.id);
  const stepIndex = Number.isInteger(parsed) && parsed >= 0 ? parsed : Math.max(fromPath, 0);
  // The section refresh (ADR 0009 §3) or a review step inside the unit (ADR 0019 §2) comes before the current step.
  // Decided once, when the route opens: cards that fall due during the lesson must not throw a lesson in progress out
  // to Learn (audit PLY-01); the gate still applies at the next Continue.
  const [refreshFirst] = useState(() => {
    const s = useAppStore.getState();
    const now = new Date();
    return stepIndex === s.path.nextIndex && (sectionRefreshState(s, now).gate.kind === 'refresh' || reviewStepState(s, now).gate.kind === 'review');
  });

  if (!lesson) {
    return (
      <Screen>
        <AppText variant="heH2" style={{ textAlign: 'center', marginTop: 80 }}>
          השיעור לא נמצא
        </AppText>
        <Button title="אחורה" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }

  if (refreshFirst) return <Redirect href="/learn" />;

  // key: switching lesson ids must rebuild the session.
  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={stepIndex} />;
}
