import { View } from 'react-native';

import { useTheme } from './theme';

interface Star8Props {
  size?: number;
  /** Optional glyph or content drawn in the middle (e.g. a number). */
  children?: React.ReactNode;
  /** Theme colour token that replaces the default primary tint (fill and outline), e.g. 'xp' for confetti. */
  tint?: 'xp' | 'streak' | 'success' | 'primary' | 'secondary';
}

/** Decorative 8-point star: two squares, one rotated 45deg. Tokens only, no images. */
export function Star8({ size = 120, children, tint }: Star8Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fill = tint ? c[tint] : c.primarySoft;
  const line = tint ? c[tint] : c.primary;
  const sq = size * 0.72;
  const base = { position: 'absolute' as const, width: sq, height: sq, borderRadius: sq * 0.12 };
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={[base, { backgroundColor: fill, borderWidth: 2, borderColor: line }]} />
      <View style={[base, { backgroundColor: fill, borderWidth: 2, borderColor: line, transform: [{ rotate: '45deg' }] }]} />
      <View style={{ width: sq * 0.8, height: sq * 0.8, borderRadius: sq * 0.4, backgroundColor: fill, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
    </View>
  );
}
