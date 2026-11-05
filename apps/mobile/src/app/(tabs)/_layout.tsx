import { Tabs } from 'expo-router';
import { Text, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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

// The bar has a fixed height, so the label stops growing at 1.2x the system font size (larger text would be clipped).
const tabLabel = ({ color, children }: { color: ColorValue; children: string }) => (
  <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ color: String(color), fontFamily: 'Heebo_600SemiBold', fontSize: 13, textAlign: 'center' }}>
    {children}
  </Text>
);

export default function TabsLayout() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        // Ink for the active tab: the accent belongs to the unit being learned, not to the app's chrome.
        tabBarActiveTintColor: theme.colors.text,
        tabBarInactiveTintColor: theme.colors.textTertiary,
        // An explicit height: with the default one the label under the icon was squeezed to 3 px and could not be read.
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          borderTopWidth: 1,
          paddingTop: 6,
          paddingBottom: insets.bottom + 6,
          height: 64 + insets.bottom,
        },
        tabBarLabelPosition: 'below-icon',
        tabBarLabel: tabLabel,
      }}
    >
      {/* Five tabs since the 2026-11 redesign (docs/plans/2026-11-redesign.md §1): Today holds Continue and the review, the
          path is its own tab, the words became a tab. The route names (and testIDs) of Learn and Profile stay. */}
      <Tabs.Screen name="learn" options={{ title: 'היום', tabBarIcon: icon('target'), tabBarButtonTestID: 'tab-learn' }} />
      <Tabs.Screen name="path" options={{ title: 'מסלול', tabBarIcon: icon('route'), tabBarButtonTestID: 'tab-path' }} />
      <Tabs.Screen name="words" options={{ title: 'מילים', tabBarIcon: icon('book'), tabBarButtonTestID: 'tab-words' }} />
      {/* Friends need an account: a build with no backend configured has no Friends tab (docs/screens/friends.md). A guest in a build WITH accounts keeps the tab, which shows the sign-in prompt. */}
      <Tabs.Screen
        name="friends"
        options={{ title: 'חברים', tabBarIcon: friendsIcon, tabBarButtonTestID: 'tab-friends', ...(accountAvailable ? {} : { href: null }) }}
      />
      <Tabs.Screen name="profile" options={{ title: 'אני', tabBarIcon: icon('user'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
