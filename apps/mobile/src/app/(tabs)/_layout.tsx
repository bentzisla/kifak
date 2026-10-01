import { Tabs } from 'expo-router';
import { ColorValue, View } from 'react-native';

import { useTheme } from '@/ui';

type Shape = 'diamond' | 'circle' | 'square';

// Simple geometric tab glyphs drawn from tokens (until the icon set of docs/03 §12.4 exists). They take the tab tint,
// so the icon and the label always share one color.
const icon = (shape: Shape) => ({ color, focused }: { color: ColorValue; focused: boolean }) => (
  <View
    style={{
      width: shape === 'diamond' ? 17 : 22,
      height: shape === 'diamond' ? 17 : 22,
      borderWidth: 2.5,
      borderColor: color,
      backgroundColor: focused ? color : 'transparent',
      borderRadius: shape === 'circle' ? 11 : shape === 'square' ? 6 : 3,
      transform: shape === 'diamond' ? [{ rotate: '45deg' }] : undefined,
    }}
  />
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
      <Tabs.Screen name="learn" options={{ title: 'למידה', tabBarIcon: icon('diamond'), tabBarButtonTestID: 'tab-learn' }} />
      <Tabs.Screen name="practice" options={{ title: 'תרגול', tabBarIcon: icon('circle'), tabBarButtonTestID: 'tab-practice' }} />
      <Tabs.Screen name="profile" options={{ title: 'פרופיל', tabBarIcon: icon('square'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
