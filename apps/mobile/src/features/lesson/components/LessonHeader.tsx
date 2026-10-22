import { Pressable, StyleSheet, View } from 'react-native';

import { Icon, ProgressBar, space } from '@/ui';

import { rowFromRight } from './layout';

/**
 * Top bar: close icon at the start (right) edge, an optional "last explanation" lightbulb, and the lesson ProgressBar
 * filling the rest. No "3/14" counter: it counted graded exercises while the bar counts every card, so the two disagreed
 * (vibe-coded audit, finding 12; open-items I28). `done`/`total` stay as the screen reader's value.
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
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityValue={total > 0 ? { min: 0, max: total, now: done, text: `${done} \u05DE\u05EA\u05D5\u05DA ${total}` } : { min: 0, max: 100, now: Math.round(ratio * 100) }}
      >
        <ProgressBar ratio={ratio} variant="lesson" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, height: 56, paddingHorizontal: space.gutter },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1, marginEnd: space.s2 },
});
