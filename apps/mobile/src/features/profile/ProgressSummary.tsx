import { dailyGoalProgress } from '@app/core';
import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, ProgressBar, useTheme } from '@/ui';

/**
 * Daily-goal progress summary: streak, today's XP against the goal, and a thin bar.
 * Lives on the profile screen only.
 */
export function ProgressSummary() {
  const { theme } = useTheme();
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const goal = dailyGoalProgress(todayXp, goalXp);
  const shown = Math.min(goal.done, goal.goal);
  const remaining = goal.reached ? 'היעד היומי הושלם!' : `עוד ${goal.left} XP ליעד היומי`;
  return (
    <Card variant="flat" style={{ gap: theme.space.s3 }} testID="profile-progress">
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          columnGap: theme.space.s4,
          rowGap: theme.space.s2,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
          <Icon name="flame" size={20} color="streak" />
          <AppText variant="heBodyStrong" color="streakText" testID="streak-value">{`רצף: ${streak}`}</AppText>
        </View>
        <AppText variant="heBodyStrong" testID="xp-value" style={{ flexShrink: 1 }}>
          {`${shown}/${goal.goal} XP היום`}
        </AppText>
      </View>
      <ProgressBar ratio={goal.fraction} variant="thin" />
      <AppText variant="heBody" color="textSecondary">
        {remaining}
      </AppText>
    </Card>
  );
}
