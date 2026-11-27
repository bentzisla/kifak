import { lessonNameHe, unitIdOfLessonId, type SessionSnapshot } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { chooseLessonSnapshot, clearLessonSnapshot, getLesson, loadLessonSnapshot } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/** "יחידה 3 · בשוק · 6 מתוך 14 תרגילים": which lesson, and how far into it. */
export function resumeLine(snapshot: Pick<SessionSnapshot, 'lessonId' | 'state'>): string {
  const lesson = getLesson(snapshot.lessonId);
  const name = lesson?.titleHe?.trim() || lessonNameHe(snapshot.lessonId, lesson?.type);
  const n = Number((unitIdOfLessonId(snapshot.lessonId) ?? '').slice(1));
  const where = Number.isFinite(n) && n > 0 ? `יחידה ${n} · ${name}` : name;
  const { completedGraded, totalGraded } = snapshot.state;
  return totalGraded > 0 ? `${where} · ${completedGraded} מתוך ${totalGraded} תרגילים` : where;
}

/**
 * Today's offer to pick up a lesson the app lost midway (open item I36): the app was closed or crashed during a lesson
 * in the last day. "להמשיך" opens it where it stopped; "להתחיל מחדש" drops it (Continue then starts lessons afresh).
 * Read again every time Today comes into view, so a lesson just finished or left is never offered.
 */
export function ResumeCard() {
  const { theme } = useTheme();
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<SessionSnapshot | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void loadLessonSnapshot(new Date()).then((s) => live && setSnapshot(s));
      return () => {
        live = false;
      };
    }, []),
  );

  if (!snapshot) return null;

  const resume = () => {
    chooseLessonSnapshot(snapshot);
    setSnapshot(undefined);
    router.push({ pathname: '/lesson/[id]', params: { id: snapshot.lessonId, step: String(snapshot.stepIndex), resume: '1' } });
  };
  const drop = () => {
    setSnapshot(undefined);
    void clearLessonSnapshot(snapshot.lessonId);
  };

  return (
    <Card variant="soft" testID="resume-card" style={{ gap: theme.space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.s3 }}>
        <Icon name="play" size={22} color="primary" />
        <View style={{ flex: 1, gap: theme.space.s1 }}>
          <AppText variant="heBodyStrong" accessibilityRole="header">
            להמשיך את השיעור?
          </AppText>
          <AppText variant="heSmall" color="textSecondary">
            השיעור נעצר באמצע. אפשר להמשיך בדיוק מאיפה שהוא נעצר.
          </AppText>
          <AppText variant="heSmall" color="text" testID="resume-line">
            {resumeLine(snapshot)}
          </AppText>
        </View>
      </View>
      <View style={{ gap: theme.space.s2 }}>
        <Button testID="resume-go" title="להמשיך את השיעור" fullWidth onPress={resume} />
        <Button testID="resume-drop" title="להתחיל מחדש" variant="ghost" size="sm" fullWidth onPress={drop} />
      </View>
    </Card>
  );
}
