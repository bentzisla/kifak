import { Tabs } from 'expo-router';
import { type ColorValue } from 'react-native';
import { accountAvailable } from '@/features/account';
import { AccountIcon } from '@/features/account/AccountIcon';
import { PillTabBar } from '@/features/tabs/PillTabBar';
// Binds the Friends store to the account for every tab route (clears the friends of an account that signs out or is deleted).
import '@/features/friends/runtime';
import { Icon, type IconName } from '@/ui';

// Line icons from the app's icon set. They take the tab tint, so icon and label always share one colour.
const icon = (name: IconName) => ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <Icon name={name} size={24} color={String(color)} strokeWidth={focused ? 2.75 : 2} />
);

// The Lucide "users" icon is not in the app's icon set yet; the account screens' icon set has it.
const friendsIcon = ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <AccountIcon name="friends" size={24} color={String(color)} strokeWidth={focused ? 2.75 : 2} />
);

export default function TabsLayout() {
  return (
    <Tabs
      // The redesign's bar: the active tab an ink pill with its name (features/tabs/PillTabBar.tsx).
      tabBar={(props) => <PillTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      {/* Five tabs since the 2026-11 redesign (docs/plans/2026-11-redesign.md §1): Today holds Continue and the review, the
          path is its own tab, the words became a tab. The route names (and testIDs) of Learn and Profile stay. */}
      <Tabs.Screen name="learn" options={{ title: 'היום', tabBarIcon: icon('sun'), tabBarButtonTestID: 'tab-learn' }} />
      <Tabs.Screen name="path" options={{ title: 'מסלול', tabBarIcon: icon('route'), tabBarButtonTestID: 'tab-path' }} />
      <Tabs.Screen name="words" options={{ title: 'מילים', tabBarIcon: icon('bookText'), tabBarButtonTestID: 'tab-words' }} />
      {/* Friends need an account: a build with no backend configured has no Friends tab (docs/screens/friends.md). A guest in a build WITH accounts keeps the tab, which shows the sign-in prompt. */}
      <Tabs.Screen
        name="friends"
        options={{ title: 'חברים', tabBarIcon: friendsIcon, tabBarButtonTestID: 'tab-friends', ...(accountAvailable ? {} : { href: null }) }}
      />
      <Tabs.Screen name="profile" options={{ title: 'אני', tabBarIcon: icon('user'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
