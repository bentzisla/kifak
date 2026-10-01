import { View } from 'react-native';

import { AppText, Card, Screen } from '@/ui';

export default function PracticeTab() {
  return (
    <Screen>
      <View style={{ paddingTop: 32 }}>
        <AppText variant="heH1">תרגול</AppText>
        <Card variant="soft" style={{ marginTop: 16 }}>
          <AppText variant="heH3">בקרוב</AppText>
          <AppText color="textSecondary">כאן יחזרו על מילים וביטויים שלמדתם, בדיוק ברגע הנכון.</AppText>
        </Card>
      </View>
    </Screen>
  );
}
