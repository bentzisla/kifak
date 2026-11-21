import { router } from 'expo-router';
import { View } from 'react-native';

import { AppText, Button, Screen, useTheme } from '@/ui';

/**
 * "Not here": an address the app has no screen for (`app/+not-found.tsx`, audit UX-13: Expo's own page is in English),
 * or a lesson or checkpoint id that is not in the course. One way out, to Learn; "אחורה" too when there is a screen to
 * go back to.
 */
export function NotFound({ title = 'הדף לא נמצא', body = 'אולי הקישור ישן, או שיש בו טעות.', testID = 'not-found' }: { title?: string; body?: string; testID?: string }) {
  const { theme } = useTheme();
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s5 }} testID={testID}>
        <View style={{ gap: theme.space.s2 }}>
          <AppText variant="heH2" style={{ textAlign: 'center' }}>
            {title}
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            {body}
          </AppText>
        </View>
        <View style={{ gap: theme.space.s3 }}>
          <Button testID="not-found-home" title="למסך הלימוד" fullWidth onPress={() => router.replace('/learn')} />
          {router.canGoBack() ? <Button testID="not-found-back" title="אחורה" variant="ghost" fullWidth onPress={() => router.back()} /> : null}
        </View>
      </View>
    </Screen>
  );
}
