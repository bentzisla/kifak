import { Pressable, StyleSheet } from 'react-native';

import { AppText } from '@/ui';

import { copy } from './copy';

/**
 * The quiet "דיווח על בעיה" link of the feedback sheet (ADR 0011 §2): small, secondary colour, underlined, and below the
 * Continue button so it never competes with it. The touch target is 44 px high.
 */
export function ReportLink({ onPress, color }: { onPress: () => void; color?: string }) {
  return (
    <Pressable testID="report-link" accessibilityRole="link" accessibilityLabel={copy.linkA11y} onPress={onPress} hitSlop={8} style={styles.link}>
      <AppText variant="heSmall" color="textSecondary" style={[styles.text, color ? { color } : null]}>
        {copy.link}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  link: { minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  text: { textDecorationLine: 'underline' },
});
