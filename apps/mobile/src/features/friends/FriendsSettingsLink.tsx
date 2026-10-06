import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { AppText, Card, Icon, useTheme } from '@/ui';

import { copy } from './copy';
// Importing the runtime binds the Friends store to the account (session.ts): signing out on this screen, in an app run
// (or a web page load) where no friends screen was opened, must still remove the offline copy of the friends.
import './runtime';

/** The row on the signed-in account screen that leads to /friends/settings (handle, private account, blocked people). */
export function FriendsSettingsLink() {
  const { theme } = useTheme();
  const router = useRouter();
  return (
    <Pressable
      testID="account-friends-settings"
      accessibilityRole="button"
      accessibilityLabel={`${copy.settings.linkRow}. ${copy.settings.linkNote}`}
      onPress={() => router.push('/friends/settings')}
    >
      <Card variant="flat" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
        <View style={{ flex: 1 }}>
          <AppText variant="heH3">{copy.settings.linkRow}</AppText>
          <AppText variant="heSmall" color="textSecondary">
            {copy.settings.linkNote}
          </AppText>
        </View>
        <Icon name="chevron" size={20} color="textSecondary" />
      </Card>
    </Pressable>
  );
}
