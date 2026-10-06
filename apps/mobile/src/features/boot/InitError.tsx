import { View } from 'react-native';

import { AppText, Button, Screen, useTheme } from '@/ui';

/**
 * Shown instead of a blank app when loading the saved progress fails (database cannot be opened, a read throws).
 * "Try again" re-runs the store's `init()`.
 */
export function InitError({ message, busy, onRetry }: { message: string; busy: boolean; onRetry: () => void }) {
  const { theme } = useTheme();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s5 }} testID="init-error">
        <AppText variant="heH2" style={{ textAlign: 'center' }}>
          משהו השתבש בטעינת ההתקדמות
        </AppText>
        {/* The message is a technical English string: keep it left-to-right. */}
        <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center', writingDirection: 'ltr' }} selectable>
          {message}
        </AppText>
        <Button testID="init-retry" title="לנסות שוב" fullWidth loading={busy} onPress={onRetry} />
      </View>
    </Screen>
  );
}
