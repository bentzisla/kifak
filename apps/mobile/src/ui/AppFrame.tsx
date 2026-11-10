import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { useTheme } from './theme';

/** The widest the app's column gets: every screen is designed for a phone, so a wider window keeps that shape. */
export const FRAME_MAX_WIDTH = 560;

/**
 * Wide windows (desktop web, tablets, unfolded foldables; audit UX-07, UI-07): the app stays a centred column of at most
 * `FRAME_MAX_WIDTH` with a hairline on each side, instead of stretching every card and button across the window. On a
 * phone it is a plain full-size view.
 */
export function AppFrame({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const wide = width > FRAME_MAX_WIDTH;
  return (
    <View style={[styles.outer, { backgroundColor: theme.colors.bg }]}>
      <View style={[styles.column, wide ? { borderStartWidth: StyleSheet.hairlineWidth, borderEndWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border } : null]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center' },
  column: { flex: 1, width: '100%', maxWidth: FRAME_MAX_WIDTH, overflow: 'hidden' },
});
