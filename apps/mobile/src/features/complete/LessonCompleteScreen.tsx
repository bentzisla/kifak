import { dailyGoalProgress, dailyGoalXp, isCheckpointLessonId, isReviewLessonId } from '@app/core';
import { Redirect, useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { useLastResult } from '@/features/lesson/result';
import { AppText, ArabicText, Button, Card, ProgressBar, Screen, Star8, useTheme } from '@/ui';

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
  const goalDone = Math.min(goal.done, goal.goal);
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

  const stat = (value: string, label: string, testID: string, color: 'text' | 'streakText' = 'text') => (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: theme.space.s4, borderRadius: theme.radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
      <AppText variant="heH1" color={color} testID={testID} style={{ textAlign: 'center' }}>{value}</AppText>
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>{label}</AppText>
    </View>
  );

  const goalCard = (
    <Card variant="flat" style={{ gap: theme.space.s3 }}>
      <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
        {goal.reached ? `היעד היומי הושלם ✓ ${goalDone}/${goal.goal} XP` : `עוד ${goal.left} XP ליעד היומי`}
      </AppText>
      <ProgressBar ratio={goal.reached ? 1 : goal.fraction} variant="thin" />
    </Card>
  );

  const stats = (
    <View style={{ flexDirection: 'row', gap: theme.space.s3 }}>
      {/* LRM keeps the plus sign on the left of the digits in RTL ("+15", not "15+"). */}
      {stat(`\u200E+${summary.xp}`, 'XP', 'complete-xp')}
      {stat(`${pct}%`, 'דיוק', 'complete-accuracy')}
      {stat(String(streak), 'ימי רצף', 'complete-streak', 'streakText')}
    </View>
  );

  const titleNode = (
    <AppText
      variant="heDisplay"
      style={{ textAlign: 'center' }}
      testID={isReview ? 'complete-review-title' : isCheckpoint ? 'complete-checkpoint-title' : undefined}
    >
      {title}
    </AppText>
  );

  const footer = (
    <View style={{ paddingVertical: theme.space.s4 }}>
      <Button
        testID="complete-continue"
        title="המשך"
        onPress={() => router.replace(isReview ? '/practice' : '/learn')}
        fullWidth
      />
    </View>
  );

  if (isCheckpoint) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s7 }}>
          <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
            <Star8 size={128}>
              <AppText variant="heDisplay" color="onPrimarySoft">✓</AppText>
            </Star8>
            {titleNode}
          </View>
          {stats}
          {goalCard}
        </View>
        {footer}
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ gap: theme.space.s5, paddingTop: theme.space.s7, paddingBottom: theme.space.s5 }}
        showsVerticalScrollIndicator={false}
      >
        {titleNode}
        {isReview && (
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>{`חזרה על ${last.summary.itemGrades.length} פריטים`}</AppText>
        )}

        {stats}
        {goalCard}

        {words.length > 0 && (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH3">מילים חדשות ({words.length})</AppText>
            {words.map((w) => (
              <View
                key={w.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space.s4,
                  paddingHorizontal: theme.space.s4,
                  paddingVertical: theme.space.s2,
                  borderRadius: theme.radius.md,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                }}
              >
                <AppText variant="heBody" color="textSecondary" style={{ flex: 1 }}>{w.he.join(' / ')}</AppText>
                <ArabicText text={w.text} size="S" gender={gender} />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
      {footer}
    </Screen>
  );
}
