import { Pressable, View } from 'react-native';

import { AppText, useTheme } from '@/ui';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
};

/** Single-select option row (radio-like card). */
export function Choice({ testID, title, subtitle, selected, onPress }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={{
        minHeight: 64,
        borderRadius: theme.radius.lg,
        borderWidth: 2,
        borderColor: selected ? c.primary : c.border,
        backgroundColor: selected ? c.primarySoft : c.surface,
        paddingHorizontal: theme.space.s5,
        paddingVertical: theme.space.s4,
        justifyContent: 'center',
      }}
    >
      <View>
        <AppText variant="heH3" color={selected ? 'onPrimarySoft' : 'text'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="heBody" color={selected ? 'onPrimarySoft' : 'textSecondary'}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}
