import { View } from 'react-native';

import { useTheme } from './theme';

interface Star8Props {
  size?: number;
  /** Optional glyph or content drawn in the middle (e.g. a number). */
  children?: React.ReactNode;
}

/** Decorative 8-point star: two squares, one rotated 45deg. Tokens only, no images. */
export function Star8({ size = 120, children }: Star8Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const sq = size * 0.72;
  const base = { position: 'absolute' as const, width: sq, height: sq, borderRadius: sq * 0.12 };
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={[base, { backgroundColor: c.primarySoft, borderWidth: 2, borderColor: c.primary }]} />
      <View style={[base, { backgroundColor: c.primarySoft, borderWidth: 2, borderColor: c.primary, transform: [{ rotate: '45deg' }] }]} />
      <View style={{ width: sq * 0.8, height: sq * 0.8, borderRadius: sq * 0.4, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
        {children}
      </View>
    </View>
  );
}
