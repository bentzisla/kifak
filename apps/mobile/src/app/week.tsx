import { View } from 'react-native';

import { useAppStore } from '@/data';
import { KnowledgeCard } from '@/features/profile/KnowledgeCard';
import { LearningReportCard } from '@/features/profile/LearningReportCard';
import { ProgressSummary } from '@/features/profile/ProgressSummary';
import { SubScreen } from '@/features/profile/SubScreen';
import { useProfileMeasures } from '@/features/profile/useProfileMeasures';
import { Card, StatRow, space } from '@/ui';

/**
 * `/week`: "השבוע שלך", opened from its row on Me: the weekly report (ADR 0016 §3), what the learner knows and can do,
 * today's streak and goal, and the totals.
 */
export default function WeekRoute() {
  const measures = useProfileMeasures();
  const longest = useAppStore((s) => s.streak.longest);
  const totalXp = useAppStore((s) => s.totalXp);
  return (
    <SubScreen title="השבוע שלך" testID="week-screen">
      <View style={{ gap: space.s5 }}>
        <LearningReportCard />
        <KnowledgeCard data={measures} />
        <ProgressSummary />
        <Card variant="outlined" style={{ gap: 0 }} testID="profile-stats">
          <StatRow
            stats={[
              { value: String(totalXp), label: 'סה״כ XP', icon: 'star', color: 'xpText' },
              { value: String(longest), label: 'שיא רצף', icon: 'trophy', color: 'streakText' },
            ]}
          />
        </Card>
      </View>
    </SubScreen>
  );
}
