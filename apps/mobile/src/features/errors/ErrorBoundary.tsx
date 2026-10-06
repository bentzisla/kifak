import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { View } from 'react-native';

import { AppText, Button, Screen, ThemeProvider, useTheme } from '@/ui';

import { reportError } from './report';

function ErrorView({ error, retry }: ErrorBoundaryProps) {
  const { theme } = useTheme();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s5 }} testID="render-error">
        <AppText variant="heH2" style={{ textAlign: 'center' }}>
          משהו השתבש
        </AppText>
        {/* The message is a technical English string: keep it left-to-right. */}
        <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center', writingDirection: 'ltr' }} selectable>
          {error.message}
        </AppText>
        <Button testID="render-error-retry" title="לנסות שוב" fullWidth onPress={() => void retry()} />
      </View>
    </Screen>
  );
}

/**
 * Expo Router's error boundary for the whole app (re-exported from `app/_layout.tsx`): shown instead of a blank or
 * crashed screen when a route fails to render. Reports the failure once (the reporter drops repeats) and offers a retry.
 * It replaces the root layout, so it sets up its own theme (system) and hides the splash screen that layout never got to hide.
 */
export function ErrorBoundary(props: ErrorBoundaryProps) {
  const { error } = props;
  useEffect(() => {
    reportError('render', error);
  }, [error]);
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <ThemeProvider>
      <ErrorView {...props} />
    </ThemeProvider>
  );
}
