import { Tabs } from 'expo-router';
import { Text } from 'react-native';

import { useTheme } from '@/ui';

// Placeholder glyphs until the icon set from docs/03-design-system.md §12.4 is drawn.
const icon = (glyph: string) => ({ focused }: { focused: boolean }) => (
  <Text style={{ fontSize: 22, opacity: focused ? 1 : 0.5 }}>{glyph}</Text>
);

export default function TabsLayout() {
  const { theme } = useTheme();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textTertiary,
        tabBarStyle: { backgroundColor: theme.colors.surface, borderTopColor: theme.colors.border },
        tabBarLabelStyle: { fontFamily: 'Rubik_500Medium', fontSize: 13 },
      }}
    >
      <Tabs.Screen name="learn" options={{ title: 'למידה', tabBarIcon: icon('🧭'), tabBarButtonTestID: 'tab-learn' }} />
      <Tabs.Screen name="practice" options={{ title: 'תרגול', tabBarIcon: icon('🔁'), tabBarButtonTestID: 'tab-practice' }} />
      <Tabs.Screen name="profile" options={{ title: 'פרופיל', tabBarIcon: icon('🙂'), tabBarButtonTestID: 'tab-profile' }} />
    </Tabs>
  );
}
