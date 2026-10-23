import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { FocusPressable, radius, space, type, useTheme } from '@/ui';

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
  // The answer is written on a notebook line (docs/plans/2026-10-ui-redesign.md §6): a rule under the row, tinted with
  // the verdict after "בדיקה"; a second, fainter rule below shows where a long answer continues.
  const rule = verdict === 'correct' ? c.success : verdict === 'wrong' ? c.error : verdict === 'almost' ? c.warning : c.outline;

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.answerRow, { borderBottomColor: rule, backgroundColor: rowTint }]}
        accessibilityLabel={`תשובה: ${placed.map((i) => tiles[i]!.text).join(' ')}`}
        testID="answer-row"
      >
        {placed.map((idx, n) => (
          <FocusPressable
            key={idx}
            ringRadius={radius.tile}
            ringInset={3}
            testID={`answer-tile-${n}`}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityHint="הקשה כפולה מסירה"
            onPress={() => emit(placed.filter((p) => p !== idx))}
            style={({ pressed }) => (pressed && !disabled ? styles.pressed : null)}
          >
            {face(tiles[idx]!)}
          </FocusPressable>
        ))}
      </View>
      <View style={[styles.secondRule, { backgroundColor: c.border }]} />
      <View style={[styles.bank, { backgroundColor: c.bgSunken }]}>
        {tiles.map((t, i) => {
          const used = placedSet.has(i);
          return (
            <FocusPressable
              key={i}
              ringRadius={radius.tile}
              ringInset={3}
              testID={`tile-${i}`}
              disabled={disabled || used}
              accessibilityRole="button"
              accessibilityHint="הקשה כפולה מוסיפה לתשובה"
              accessibilityState={{ disabled: used }}
              onPress={() => emit([...placed, i])}
              // A tile gives a little under the finger (R10, docs/plans/2026-10-ui-redesign.md §4.4).
              style={({ pressed }) => (pressed && !disabled && !used ? styles.pressed : null)}
            >
              {used ? <View style={{ opacity: 0 }}>{face(t)}</View> : face(t)}
              {used && <View style={[StyleSheet.absoluteFill, styles.slot, { borderColor: c.border }]} />}
            </FocusPressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: 0.96 }] },
  answerRow: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    gap: space.tileGapH,
    rowGap: space.tileGapV,
    minHeight: 80,
    paddingHorizontal: space.s2,
    paddingTop: space.s3,
    paddingBottom: space.s3,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomWidth: 2,
    alignContent: 'flex-end',
    alignItems: 'flex-end',
  },
  secondRule: { height: 1, marginTop: 34, marginBottom: space.s6, opacity: 0.9 },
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
    borderRadius: radius.tile,
    borderWidth: 1,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { opacity: 0.4 },
  slot: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.tile },
  ar: { fontFamily: type.arS.fontFamily, fontSize: 26, lineHeight: 44, writingDirection: 'rtl' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: 18, lineHeight: 26, writingDirection: 'rtl' },
  tr: { fontFamily: type.trS.fontFamily, fontSize: 12, lineHeight: 16, writingDirection: 'rtl' },
});
