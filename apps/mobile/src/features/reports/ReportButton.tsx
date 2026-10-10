import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/ui';

import { copy } from './copy';

/**
 * The corner "דיווח על בעיה" icon of the feedback sheet (ADR 0011 §2): a small muted flag at the top of the sheet,
 * on the side opposite the verdict title and far from the Continue button, so a tap meant for "המשך" never lands on it.
 * The glyph is 22 px inside a 44 x 44 touch target (no hitSlop: the box is already the target and must not grow
 * toward the answer card below).
 */
export function ReportButton({ onPress, color }: { onPress: () => void; color?: string }) {
  return (
    <Pressable testID="report-link" accessibilityRole="button" accessibilityLabel={copy.link} onPress={onPress} style={styles.button}>
      <Icon name="flag" size={22} color={color ?? 'textSecondary'} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Negative margins keep the 44 px target from making the title row taller or pushing the glyph off the gutter.
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginVertical: -6, marginHorizontal: -10, opacity: 0.75 },
});
