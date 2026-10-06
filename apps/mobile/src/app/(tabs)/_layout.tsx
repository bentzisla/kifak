import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import { accountAvailable } from '@/features/account';
import { AccountIcon } from '@/features/account/AccountIcon';
// Binds the Friends store to the account for every tab route (clears the friends of an account that signs out or is deleted).
import '@/features/friends/runtime';
import { Icon, useTheme, type IconName } from '@/ui';

// Line icons from the app's icon set. They take the tab tint, so icon and label always share one colour.
const icon = (name: IconName) => ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <Icon name={name} size={24} color={String(color)} strokeWidth={focused ? 2.75 : 2} />
);

// The Lucide "users" icon is not in the app's icon set yet; the account screens' icon set has it.
const friendsIcon = ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <AccountIcon name="friends" size={24} color={String(color)} strokeWidth={focused ? 2.75 : 2} />
);

export default function TabsLayout() {
  const { theme } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textTertiary,
        tabBarStyle: { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border, borderTopWidth: 2, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: 'Rubik_500Medium', fontSize: 13 },
      }}
    >
      <Tabs.Screen name="learn" options={{ title: 'למידה', tabBarIcon: icon('route'), tabBarButtonTestID: 'tab-learn' }} />
      <Tabs.Screen name="practice" options={{ title: 'תרגול', tabBarIcon: icon('repeat'), tabBarButtonTestID: 'tab-practice' }} />
      {/* Friends need an account: a build with no backend configured has no Friends tab (docs/screens/friends.md). A guest in a build WITH accounts keeps the tab, which shows the sign-in prompt. */}
      <Tabs.Screen
        name="friends"
        options={{ title: 'חברים', tabBarIcon: friendsIcon, tabBarButtonTestID: 'tab-friends', ...(accountAvailable ? {} : { href: null }) }}
      />
      <Tabs.Screen name="profile" options={{ title: 'פרופיל', tabBarIcon: icon('user'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
