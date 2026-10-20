import React from 'react';
import { View } from 'react-native';

import { useTheme } from './theme';
import { space } from './tokens';

/**
 * The small handle at the top of a bottom sheet (docs/plans/2026-10-ui-redesign.md §6, sheets and modals): it says "this
 * slides up from the bottom". Decorative; the sheet's own close button and the scrim close it.
 */
export function SheetGrabber() {
  const { theme } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: theme.colors.outline, opacity: 0.5, marginTop: -space.s2, marginBottom: space.s1 }}
    />
  );
}
