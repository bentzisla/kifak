import { View } from 'react-native';

import { AppText, Button, Screen, Star8, fonts, mk, useTheme } from '@/ui';

/**
 * Shown instead of a blank app when loading the saved progress fails (database cannot be opened, a read throws).
 * "Try again" re-runs the store's `init()`. The mockup's "שגיאת פתיחה": a quiet star, the title, a calm line that the
 * progress is safe, and the button at the bottom.
 */
export function InitError({ message, busy, onRetry }: { message: string; busy: boolean; onRetry: () => void }) {
  const { theme } = useTheme();
  return (
    <Screen>
      <View style={{ flex: 1 }} testID="init-error">
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: mk(10) }}>
          <Star8 size={mk(44)} />
          <AppText variant="heH2" style={{ textAlign: 'center', fontFamily: fonts.fontUi[900], fontSize: mk(17), lineHeight: mk(23), marginTop: mk(8) }}>
            משהו השתבש בפתיחה
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center', fontSize: mk(12.5), lineHeight: mk(19) }}>
            {'ההתקדמות שלך שמורה במכשיר. {נסה|נסי} לפתוח שוב.'}
          </AppText>
          {/* The message is a technical English string: keep it left-to-right. */}
          <AppText variant="heCaption" color="textTertiary" style={{ textAlign: 'center', writingDirection: 'ltr' }} selectable>
            {message}
          </AppText>
        </View>
        <View style={{ paddingBottom: theme.space.s5 }}>
          <Button testID="init-retry" title="לנסות שוב" fullWidth loading={busy} onPress={onRetry} />
        </View>
      </View>
    </Screen>
  );
}
