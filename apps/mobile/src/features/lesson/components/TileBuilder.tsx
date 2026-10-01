import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { space, type, useTheme } from '@/ui';

import { rowFromRight } from './layout';

export interface TileSpec {
  text: string;
  /** Small Hebrew transliteration under an Arabic tile. */
  translit?: string;
}

interface Props {
  /** Bank tiles in their (already shuffled) display order. */
  tiles: TileSpec[];
  /** Arabic tiles use the Arabic face, Hebrew tiles (tile_build_he) the UI face. */
  script: 'ar' | 'he';
  disabled: boolean;
  /** Placed tile texts in answer order (first = rightmost), or undefined when nothing is placed. */
  onChange: (placed: string[] | undefined) => void;
  /** Set after submit: tint the answer row. */
  verdict?: 'correct' | 'almost' | 'wrong';
}

/**
 * Tap-to-move tile builder. A tapped bank tile jumps to the answer row (leaving a dotted slot in the bank so
 * the layout does not jump); tapping a placed tile returns it. Both rows start at the RIGHT edge.
 * testIDs: bank `tile-<i>` (i = index in the displayed bank), placed `answer-tile-<n>`.
 */
export function TileBuilder({ tiles, script, disabled, onChange, verdict }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  // placed: indices into `tiles`, in placement order.
  const [placed, setPlaced] = useState<number[]>([]);

  const emit = (next: number[]) => {
    setPlaced(next);
    onChange(next.length ? next.map((i) => tiles[i]!.text) : undefined);
  };

  const placedSet = useMemo(() => new Set(placed), [placed]);
  const rowTint =
    verdict === 'correct' ? c.successSoft : verdict === 'wrong' ? c.errorSoft : verdict === 'almost' ? c.warningSoft : undefined;

  const face = (t: TileSpec, ghost?: boolean) => (
    <View style={[styles.tile, { backgroundColor: c.surface, borderColor: c.border, borderBottomColor: c.outline }, ghost && styles.ghost]}>
      <Text style={[script === 'ar' ? styles.ar : styles.he, { color: c.text }]}>{t.text}</Text>
      {t.translit ? <Text style={[styles.tr, { color: c.textSecondary }]}>{t.translit}</Text> : null}
    </View>
  );

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.answerRow, { borderColor: c.border, backgroundColor: rowTint }]}
        accessibilityLabel={`תשובה: ${placed.map((i) => tiles[i]!.text).join(' ')}`}
        testID="answer-row"
      >
        {placed.map((idx, n) => (
          <Pressable
            key={idx}
            testID={`answer-tile-${n}`}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityHint="לחצו פעמיים להסרה"
            onPress={() => emit(placed.filter((p) => p !== idx))}
          >
            {face(tiles[idx]!)}
          </Pressable>
        ))}
      </View>
      <View style={[styles.bank, { backgroundColor: c.bgSunken }]}>
        {tiles.map((t, i) => {
          const used = placedSet.has(i);
          return (
            <Pressable
              key={i}
              testID={`tile-${i}`}
              disabled={disabled || used}
              accessibilityRole="button"
              accessibilityHint="לחצו פעמיים להוספה לתשובה"
              accessibilityState={{ disabled: used }}
              onPress={() => emit([...placed, i])}
            >
              {used ? <View style={{ opacity: 0 }}>{face(t)}</View> : face(t)}
              {used && <View style={[StyleSheet.absoluteFill, styles.slot, { borderColor: c.border }]} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: space.s5 },
  answerRow: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    gap: space.tileGapH,
    rowGap: space.tileGapV,
    minHeight: 76,
    padding: space.s3,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: 'dashed',
    alignContent: 'flex-start',
  },
  bank: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    gap: space.tileGapH,
    rowGap: space.tileGapV,
    padding: space.s4,
    borderRadius: 20,
    minHeight: 76,
  },
  tile: {
    minHeight: 56,
    minWidth: 56,
    paddingHorizontal: space.s4,
    paddingVertical: space.s2,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { opacity: 0.4 },
  slot: { borderWidth: 2, borderStyle: 'dashed', borderRadius: 14 },
  ar: { fontFamily: type.arS.fontFamily, fontSize: 24, lineHeight: 40, writingDirection: 'rtl' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: 18, lineHeight: 26, writingDirection: 'rtl' },
  tr: { fontFamily: type.trS.fontFamily, fontSize: 12, lineHeight: 16, writingDirection: 'rtl' },
});
