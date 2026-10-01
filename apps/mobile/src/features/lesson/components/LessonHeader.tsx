import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ProgressBar, space, useTheme } from '@/ui';

import { rowFromRight } from './layout';

/** Top bar: ✕ at the start (right) edge, lesson ProgressBar filling the rest. */
export function LessonHeader({ ratio, onClose }: { ratio: number; onClose: () => void }) {
  const { theme } = useTheme();
  return (
    <View style={styles.row}>
      <Pressable testID="close" accessibilityRole="button" accessibilityLabel="יציאה מהשיעור" onPress={onClose} style={styles.close}>
        <AppText variant="heH2" style={{ color: theme.colors.textSecondary }}>
          ✕
        </AppText>
      </Pressable>
      <View style={styles.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}>
        <ProgressBar ratio={ratio} variant="lesson" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, height: 56, paddingHorizontal: space.gutter },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1 },
});
