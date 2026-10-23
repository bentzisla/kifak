import React from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';
import { fonts, space } from './tokens';

/**
 * PillButton: a small BUTTON ("ההסבר הקודם", "הכרטיס הקודם"): a sea outline on the surface, an icon at its start, and it
 * gives under the finger. The look of a `Tag` (soft fill, no outline) is kept for labels only. Hit area at least 44 dp.
 */
export function PillButton({ label, icon, onPress, testID, accessibilityLabel }: { label: string; icon?: IconName; onPress: () => void; testID?: string; accessibilityLabel?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      hitSlop={6}
      style={({ pressed }) => ({ alignSelf: 'flex-start', transform: [{ scale: pressed ? 0.97 : 1 }] })}
    >
      {({ pressed }) => (
        <View
          style={{
            minHeight: 36,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s2,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: c.primary,
            backgroundColor: pressed ? c.primarySoft : c.surface,
            paddingHorizontal: space.s4,
          }}
        >
          {icon ? <Icon name={icon} size={16} color="primary" /> : null}
          <AppText variant="heSmall" color="primary" style={{ fontFamily: fonts.fontUi[600] }}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}
