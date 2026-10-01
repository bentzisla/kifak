import { Pressable, StyleSheet, Text } from 'react-native';

import { useTheme } from '@/ui';

interface Props {
  onPress: () => void;
  size?: 'xl' | 'lg' | 'md' | 'sm';
  slow?: boolean;
  playing?: boolean;
  /** Audio disabled in prefs: shown muted, press does nothing. */
  muted?: boolean;
  testID?: string;
  label?: string;
}

const SIZES = { xl: 96, lg: 64, md: 48, sm: 40 } as const;

/** Round speaker / turtle (slow) button. Hit area is at least 48dp (the `sm` visual is padded by hitSlop). */
export function AudioButton({ onPress, size = 'lg', slow, playing, muted, testID, label }: Props) {
  const { theme } = useTheme();
  const d = SIZES[size];
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={muted ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? (slow ? 'השמעה איטית' : 'השמעה')}
      hitSlop={size === 'sm' ? 8 : 0}
      style={[
        styles.base,
        {
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: playing ? c.primary : c.primarySoft,
          borderColor: c.primary,
          opacity: muted ? 0.45 : 1,
        },
      ]}
    >
      <Text style={{ fontSize: d * 0.45 }}>{muted ? '🔇' : slow ? '🐢' : playing ? '🔊' : '🔈'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
});
