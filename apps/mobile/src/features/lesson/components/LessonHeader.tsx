import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { Icon, ProgressBar, mk, radius, space, useTheme } from '@/ui';

import { endMargin, rowFromRight } from './layout';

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
  highlight = false,
}: {
  highlight?: boolean;
  ratio: number;
  onClose: () => void;
  onExplanation?: () => void;
  done?: number;
  total?: number;
}) {
  const { theme } = useTheme();
  return (
    <View style={styles.row}>
      <Pressable testID="close" accessibilityRole="button" accessibilityLabel="יציאה מהשיעור" onPress={onClose} style={styles.close}>
        <Icon name="close" size={26} color="textSecondary" />
      </Pressable>
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityValue={total > 0 ? { min: 0, max: total, now: done, text: `${done} \u05DE\u05EA\u05D5\u05DA ${total}` } : { min: 0, max: 100, now: Math.round(ratio * 100) }}
      >
        {total >= MIN_SEGMENTS && total <= MAX_SEGMENTS ? <SegmentedProgress ratio={ratio} segments={total} /> : <ProgressBar ratio={ratio} variant="lesson" />}
      </View>
      {/* The mockup's `.lh`: the close mark, the segments, and the lightbulb at the far end. */}
      {onExplanation ? (
        <Pressable testID="last-explanation" accessibilityRole="button" accessibilityLabel="ההסבר האחרון" onPress={onExplanation} style={styles.close}>
          {/* A fill from the first render (transparent until lit) and a clip: a fill added to a rounded view later was drawn
              square on Android (a learner's report, 1.11.0). */}
          <View style={[styles.bulb, { backgroundColor: highlight ? theme.colors.primarySoft : 'transparent' }]}>
            <Icon name="lightbulb" size={24} color={highlight ? 'primary' : 'textSecondary'} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Segments only while each one stays wide enough to read as a step; otherwise the continuous bar. */
const MIN_SEGMENTS = 4;
const MAX_SEGMENTS = 20;

/**
 * The lesson bar cut into one segment per graded exercise (docs/plans/2026-11-redesign.md §4, stage 3). The fill is
 * still the player's `ratio` (every card counts), spread over the segments, so it never disagrees with the old bar.
 */
export function SegmentedProgress({ ratio, segments }: { ratio: number; segments: number }) {
  const v = useSharedValue(0);
  const clamped = Math.max(0, Math.min(1, ratio));
  useEffect(() => {
    // The mockup's `.segs i.go`: a segment fills from the right in 450 ms (the motion table's "תשובה נכונה").
    v.value = withTiming(clamped, { duration: 450, easing: Easing.bezier(0.2, 0.8, 0.2, 1) });
  }, [clamped, v]);
  return (
    <View style={styles.segments} testID="progress-segments">
      {Array.from({ length: segments }, (_, i) => (
        <Segment key={i} index={i} segments={segments} value={v} />
      ))}
    </View>
  );
}

function Segment({ index, segments, value }: { index: number; segments: number; value: SharedValue<number> }) {
  const { theme } = useTheme();
  const fill = useAnimatedStyle(() => {
    const f = Math.max(0, Math.min(1, value.value * segments - index));
    return { width: `${f * 100}%` };
  });
  return (
    <View style={[styles.segment, { backgroundColor: theme.colors.border }]}>
      <Animated.View style={[styles.segmentFill, { backgroundColor: theme.colors.primary }, fill]} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The mockup's `.segs`: 5 pt bars 3 pt apart on its 284 pt screen.
  segments: { flexDirection: rowFromRight, gap: mk(3), height: mk(5) },
  segment: { flex: 1, borderRadius: radius.pill, overflow: 'hidden', flexDirection: rowFromRight },
  segmentFill: { height: '100%', borderRadius: radius.pill },
  row: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, height: 56, paddingHorizontal: space.gutter },
  bulb: { width: 40, height: 40, borderRadius: 20, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  bar: { flex: 1, [endMargin]: space.s2 },
});
