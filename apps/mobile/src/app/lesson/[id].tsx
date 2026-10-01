import { router, useLocalSearchParams } from 'expo-router';

import { getLesson, useAppStore } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { AppText, Button, Screen } from '@/ui';

/** `/lesson/<lessonId>?step=<path step index>` (lesson id like "u01.l1"). */
export default function LessonRoute() {
  const { id, step } = useLocalSearchParams<{ id: string; step?: string }>();
  const steps = useAppStore((s) => s.steps);
  const lesson = id ? getLesson(String(id)) : undefined;

  if (!lesson) {
    return (
      <Screen>
        <AppText variant="heH2" style={{ textAlign: 'center', marginTop: 80 }}>
          השיעור לא נמצא
        </AppText>
        <Button title="חזרה" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Screen>
    );
  }

  const parsed = step === undefined ? NaN : Number.parseInt(String(step), 10);
  const fromPath = steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === lesson.id);
  const stepIndex = Number.isInteger(parsed) && parsed >= 0 ? parsed : Math.max(fromPath, 0);

  // key: switching lesson ids must rebuild the session.
  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={stepIndex} />;
}
