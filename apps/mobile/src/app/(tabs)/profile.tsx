import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Screen } from '@/ui';

export default function ProfileTab() {
  const name = useAppStore((s) => s.prefs.name);
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  return (
    <Screen>
      <View style={{ paddingTop: 32, gap: 16 }}>
        <AppText variant="heH1">{name ? `שלום, ${name}` : 'פרופיל'}</AppText>
        <Card variant="flat" style={{ gap: 8 }}>
          <AppText variant="heBodyStrong">{`רצף: ${streak} ימים`}</AppText>
          <AppText variant="heBodyStrong">{`XP היום: ${todayXp}`}</AppText>
        </Card>
        <Card variant="soft">
          <AppText variant="heH3">בקרוב</AppText>
          <AppText color="textSecondary">הגדרות ופרטי למידה יגיעו בגרסה הבאה.</AppText>
        </Card>
      </View>
    </Screen>
  );
}
