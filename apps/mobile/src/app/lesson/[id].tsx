import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { gateBeforeStep, getLesson, takeChosenLessonSnapshot, useAppStore } from '@/data';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { AppText, Button, Screen } from '@/ui';

/**
 * `/lesson/<lessonId>?step=<path step index>[&resume=1]` (lesson id like "u01.l1"; without `step`, the lesson's own path step, or -1 off the path). The current step waits for the section refresh
 * like it does on the Learn screen (ADR 0009 §3), so a link cannot open the next section around it. That is decided once,
 * when the route opens (`gateBeforeStep`, audit PLY-01): a gate that turns during the lesson never throws it away.
 */
export default function LessonRoute() {
  const { id, step, resume } = useLocalSearchParams<{ id: string; step?: string; resume?: string }>();
  const steps = useAppStore((s) => s.steps);
  const lesson = id ? getLesson(String(id)) : undefined;
  const parsed = step === undefined ? NaN : Number.parseInt(String(step), 10);
  const fromPath = steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === lesson?.id);
  // A lesson off the path (Section 0's sound lessons, opened from Practice) has no step: -1, played like a replay.
  const stepIndex = Number.isInteger(parsed) && parsed >= 0 ? parsed : fromPath;
  // The section refresh (ADR 0009 §3) or a review step inside the unit (ADR 0019 §2) comes before the current step.
  // `resume=1`: the lesson Today offered to pick up where it stopped (I36). It goes on as it was, on its own step and past
  // the gate it already passed; without the chosen snapshot (a reload of this URL) the lesson starts over.
  const [snapshot] = useState(() => (resume === '1' && lesson ? takeChosenLessonSnapshot(lesson.id) : undefined));
  const [refreshFirst] = useState(() => !snapshot && gateBeforeStep(useAppStore.getState(), stepIndex, new Date(), 'lesson'));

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
  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={snapshot?.stepIndex ?? stepIndex} resume={snapshot} />;
}
