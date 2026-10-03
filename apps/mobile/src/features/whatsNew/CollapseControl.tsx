import { Pressable, View } from 'react-native';

import { AppText, Icon, useTheme } from '@/ui';

/** Header control that expands or collapses a What's new panel. The label stays visible either way. */
export function CollapseControl({
  title,
  open,
  onToggle,
  testID,
  variant = 'heH3',
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  testID: string;
  variant?: 'heH3' | 'heH2' | 'heBodyStrong';
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={open ? `הסתר ${title}` : `הצג ${title}`}
      hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, minHeight: 44 }}
    >
      <AppText variant={variant} style={{ flex: 1 }}>
        {title}
      </AppText>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
        <Icon name="chevronDown" size={20} color="textSecondary" />
      </View>
    </Pressable>
  );
}
