import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, Icon, ProgressBar, space } from '@/ui';

import { rowFromRight } from './layout';

/**
 * Top bar: close icon at the start (right) edge, an optional "last explanation" lightbulb, lesson ProgressBar filling the
 * rest, and at the end the count of graded exercises done ("3/14"; hidden when the lesson has none).
 */
export function LessonHeader({
  ratio,
  onClose,
  onExplanation,
  done = 0,
  total = 0,
}: {
  ratio: number;
  onClose: () => void;
  onExplanation?: () => void;
  done?: number;
  total?: number;
}) {
  return (
    <View style={styles.row}>
      <Pressable testID="close" accessibilityRole="button" accessibilityLabel="יציאה מהשיעור" onPress={onClose} style={styles.close}>
        <Icon name="close" size={26} color="textSecondary" />
      </Pressable>
      {onExplanation ? (
        <Pressable testID="last-explanation" accessibilityRole="button" accessibilityLabel="ההסבר האחרון" onPress={onExplanation} style={styles.close}>
          <Icon name="lightbulb" size={26} color="textSecondary" />
        </Pressable>
      ) : null}
      <View style={styles.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}>
        <ProgressBar ratio={ratio} variant="lesson" />
      </View>
      {/* LRM on both sides keeps "3/14" in this order inside the RTL row. */}
      {total > 0 ? (
        <AppText variant="heCaption" color="textSecondary" testID="lesson-counter" style={styles.counter}>
          {`\u200E${done}/${total}\u200E`}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, height: 56, paddingHorizontal: space.gutter },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1 },
  counter: { minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
