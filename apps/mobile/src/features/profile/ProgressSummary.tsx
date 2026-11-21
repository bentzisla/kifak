import { dailyGoalProgress } from '@app/core';
import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, ProgressBar, useTheme } from '@/ui';

import { streakMilestoneLine } from './streakMilestone';

/**
 * The "today" block on Profile: the streak with the days to its next milestone, today's XP (the real number, never capped
 * at the goal) and the daily goal bar. The one place on Profile for these numbers (vibe-coded audit, finding 5).
 */
export function ProgressSummary() {
  const { theme } = useTheme();
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const goal = dailyGoalProgress(todayXp, goalXp);
  const streakText = streak === 1 ? 'יום אחד ברצף' : `${streak} ימים ברצף`;
  return (
    <Card variant="flat" style={{ gap: theme.space.s3 }} testID="profile-progress">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', columnGap: theme.space.s4, rowGap: theme.space.s2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
          <Icon name="flame" size={20} color="streak" />
          <AppText variant="heBodyStrong" color="streakText" testID="streak-value" accessibilityLabel={streakText}>{streakText}</AppText>
        </View>
        <AppText variant="heBodyStrong" color="xpText" testID="xp-value" style={{ flexShrink: 1 }}>
          {`${todayXp} XP היום`}
        </AppText>
      </View>
      <ProgressBar ratio={goal.fraction} variant="thin" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: theme.space.s4 }}>
        <AppText variant="heSmall" color="textSecondary">
          {goal.reached ? 'היעד היומי הושלם' : `עוד ${goal.left} XP ליעד היומי`}
        </AppText>
        <AppText variant="heSmall" color="textSecondary" testID="streak-milestone">
          {streakMilestoneLine(streak)}
        </AppText>
      </View>
    </Card>
  );
}
