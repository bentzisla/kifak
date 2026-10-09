import { View } from 'react-native';

import { Button, Icon, useTheme } from '@/ui';

import { nudgeCopy } from './nudgeCopy';
import type { NudgeState } from './nudgeRules';

/**
 * The small "עידוד" button of a friend who has not studied today (ADR 0010 §2). `can`: opens the sheet; `sent`: disabled and
 * reads "נשלח היום ✓". Renders nothing for the other states (no hint that nudging exists for people who are not mutual friends).
 */
export function NudgeButton({ userId, state, name, onPress }: { userId: string; state: NudgeState; name: string; onPress: () => void }) {
  const { theme } = useTheme();
  if (state !== 'can' && state !== 'sent') return null;
  const sent = state === 'sent';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
      {sent ? null : <Icon name="hand" size={20} color="primary" />}
      <Button
        testID={`nudge-${userId}`}
        title={sent ? nudgeCopy.sentToday : nudgeCopy.button}
        variant="ghost"
        size="sm"
        disabled={sent}
        accessibilityLabel={sent ? nudgeCopy.sentToday : nudgeCopy.buttonA11y(name)}
        onPress={onPress}
      />
    </View>
  );
}
