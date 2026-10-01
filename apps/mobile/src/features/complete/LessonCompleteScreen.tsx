import { dailyGoalProgress, dailyGoalXp, isCheckpointLessonId, isReviewLessonId } from '@app/core';
import { Redirect, useRouter } from 'expo-router';
import { View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { useLastResult } from '@/features/lesson/result';
import { AppText, ArabicText, Button, Card, ProgressBar, Screen, useTheme } from '@/ui';

export default function LessonCompleteScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const last = useLastResult((s) => s.last);
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const gender = useAppStore((s) => s.prefs.addressGender);

  if (!last) return <Redirect href="/learn" />;

  const { summary } = last;
  const pct = Math.round(summary.accuracy * 100);
  const goal = dailyGoalProgress(todayXp, dailyGoalXp(minutes));
  const words = summary.newItemsLearned.map((id) => lexicon[id]).filter((x) => x !== undefined);
  const isReview = isReviewLessonId(last.lessonId);
  const isCheckpoint = isCheckpointLessonId(last.lessonId);
  const title = isCheckpoint
    ? 'עברת את נקודת הביקורת!'
    : isReview
    ? pct >= 60
      ? 'סיימתם את החזרה!'
      : 'סיימתם את החזרה! כל חזרה מחזקת'
    : pct === 100 ? 'מושלם!' : pct >= 60 ? 'כל הכבוד!' : 'סיימתם! כל חזרה מחזקת';

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }}>
        <AppText variant="heDisplay" testID={isReview ? 'complete-review-title' : isCheckpoint ? 'complete-checkpoint-title' : undefined}>
          {title}
        </AppText>
        {isReview && (
          <AppText variant="heBody" color="textSecondary">{`חזרה על ${last.summary.itemGrades.length} פריטים`}</AppText>
        )}

        <View style={{ flexDirection: 'row', gap: theme.space.s3 }}>
          <Card variant="flat" style={{ flex: 1 }}>
            <AppText variant="heH1" color="text" testID="complete-xp">{`+${summary.xp}`}</AppText>
            <AppText variant="heBody" color="textSecondary">XP</AppText>
          </Card>
          <Card variant="flat" style={{ flex: 1 }}>
            <AppText variant="heH1" testID="complete-accuracy">{`${pct}%`}</AppText>
            <AppText variant="heBody" color="textSecondary">דיוק</AppText>
          </Card>
          <Card variant="flat" style={{ flex: 1 }}>
            <AppText variant="heH1" color="streakText" testID="complete-streak">{String(streak)}</AppText>
            <AppText variant="heBody" color="textSecondary">ימי רצף</AppText>
          </Card>
        </View>

        <Card variant="soft" style={{ gap: theme.space.s3 }}>
          <AppText variant="heBodyStrong">
            {goal.reached ? `היעד היומי הושלם: ${goal.done}/${goal.goal} XP` : `עוד ${goal.left} XP ליעד היומי`}
          </AppText>
          <ProgressBar ratio={goal.fraction} variant="thin" />
        </Card>

        {words.length > 0 && (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH2">מילים חדשות ({words.length})</AppText>
            {words.map((w) => (
              <Card key={w.id} variant="flat" style={{ gap: theme.space.s1 }}>
                <ArabicText text={w.text} size="M" gender={gender} />
                <AppText variant="heBody" color="textSecondary">{w.he.join(' / ')}</AppText>
              </Card>
            ))}
          </View>
        )}

        <Button
          testID="complete-continue"
          title="המשך"
          onPress={() => router.replace(isReview ? '/practice' : '/learn')}
          fullWidth
        />
      </View>
    </Screen>
  );
}
