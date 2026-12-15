import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight } from './layout';

/**
 * The mockup's listening row: a big play disc in the unit colour between two quiet pills, "×0.7" (slow) on the start side
 * and "שוב" (again) on the other. testIDs: `audio` (the disc), `audio-slow`, `audio-again`.
 */
export function ListenControls({
  onPlay,
  onSlow,
  playing,
  muted,
  label,
}: {
  onPlay: () => void;
  /** Absent when the slow clip is hidden (challenge level 3 before the first miss). */
  onSlow?: () => void;
  playing: boolean;
  muted: boolean;
  label?: string;
}) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const d = 96;
  const pill = (text: string, onPress: () => void, testID: string, a11y: string) => (
    <Pressable
      testID={testID}
      onPress={muted ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, { backgroundColor: mockBg2(c, colorScheme), opacity: muted ? 0.45 : 1, transform: [{ scale: pressed ? 0.95 : 1 }] }]}
    >
      <Text style={[styles.pillText, { color: c.text }]}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      {onSlow ? pill('×0.7', onSlow, 'audio-slow', 'השמעה איטית') : <View style={styles.spacer} />}
      <Pressable
        testID="audio"
        onPress={muted ? undefined : onPlay}
        accessibilityRole="button"
        accessibilityLabel={label ?? 'השמעה'}
        style={({ pressed }) => [
          styles.disc,
          {
            width: d,
            height: d,
            borderRadius: d / 2,
            backgroundColor: playing ? c.primaryDepth : c.primaryFill,
            opacity: muted ? 0.45 : 1,
            shadowColor: c.primaryFill,
            transform: [{ scale: pressed && !muted ? 0.95 : 1 }],
          },
        ]}
      >
        <View style={{ marginLeft: mk(3) }}>
          <Icon name={muted ? 'muted' : 'play'} size={mk(26)} color="onPrimaryFill" fill={muted ? undefined : c.onPrimaryFill} />
        </View>
      </Pressable>
      {pill('שוב', onPlay, 'audio-again', 'השמעה שוב')}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'center', gap: 16, alignSelf: 'stretch' },
  // `.bigplay`: a shadow in the unit colour under the disc.
  disc: { alignItems: 'center', justifyContent: 'center', shadowOpacity: 0.45, shadowRadius: mk(14), shadowOffset: { width: 0, height: mk(8) }, elevation: 8 },
  pill: { height: 48, minWidth: 64, borderRadius: 24, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontFamily: fonts.fontUi[700], fontSize: 16, lineHeight: 24, writingDirection: 'ltr' },
  spacer: { width: 64 },
});
