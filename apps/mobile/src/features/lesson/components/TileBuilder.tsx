import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated as RNAnimated, PanResponder, Platform, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';

import { FocusPressable, radius, space, type, useReduceMotion, useTheme } from '@/ui';

import { rowFromRight } from './layout';
import { dropTarget, moveTo } from './tileOrder';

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
 * Tap-to-move tile builder. A tapped bank tile flies up to the answer row (leaving a dotted slot in the bank so
 * the layout does not jump); tapping a placed tile returns it. A placed tile can also be dragged: dropped on another
 * placed tile it takes that place, dropped below the answer row it goes back to the bank (Ben, 2026-11-04; screen
 * readers get "move earlier" / "move later" actions). Both rows start at the RIGHT edge.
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
  // Where each placed tile sits in the answer row (by tile index), for finding the drop target.
  const rects = useRef(new Map<number, LayoutRectangle>());
  const rowHeight = useRef(0);
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const [dragging, setDragging] = useState<number | undefined>();
  const drag = useRef(new RNAnimated.ValueXY()).current;

  const drop = (idx: number, dx: number, dy: number) => {
    const from = rects.current.get(idx);
    const list = placedRef.current;
    if (!from) return;
    const x = from.x + from.width / 2 + dx;
    const y = from.y + from.height / 2 + dy;
    if (y > rowHeight.current + 24) {
      emit(list.filter((p) => p !== idx));
      return;
    }
    const target = dropTarget(
      list.map((i) => rects.current.get(i)),
      x,
      y,
    );
    const next = target === undefined ? list : moveTo(list, list.indexOf(idx), target);
    if (next !== list) emit(next);
  };

  // The responders are made once per tile; they reach this render's `drop` through a ref.
  const dropRef = useRef(drop);
  dropRef.current = drop;
  const responders = useRef(new Map<number, ReturnType<typeof PanResponder.create>>());
  const responderFor = (idx: number) => {
    let r = responders.current.get(idx);
    if (!r) {
      const moved = (g: { dx: number; dy: number }) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8;
      r = PanResponder.create({
        // A tap stays the tile's own (it removes the tile); a move of a few points becomes a drag.
        onMoveShouldSetPanResponderCapture: (_e, g) => !disabledRef.current && moved(g),
        onMoveShouldSetPanResponder: (_e, g) => !disabledRef.current && moved(g),
        onPanResponderGrant: () => {
          drag.setValue({ x: 0, y: 0 });
          setDragging(idx);
        },
        onPanResponderMove: RNAnimated.event([null, { dx: drag.x, dy: drag.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_e, g) => {
          setDragging(undefined);
          drag.setValue({ x: 0, y: 0 });
          dropRef.current(idx, g.dx, g.dy);
        },
        onPanResponderTerminate: () => {
          setDragging(undefined);
          drag.setValue({ x: 0, y: 0 });
        },
        onPanResponderTerminationRequest: () => false,
      });
      responders.current.set(idx, r);
    }
    return r;
  };
  const rowTint =
    verdict === 'correct' ? c.successSoft : verdict === 'wrong' ? c.errorSoft : verdict === 'almost' ? c.warningSoft : undefined;

  const face = (t: TileSpec, ghost?: boolean, lifted?: boolean) => (
    <View
      style={[
        styles.tile,
        { backgroundColor: c.surface, borderColor: lifted ? c.primary : c.border, borderBottomColor: lifted ? c.primary : c.border },
        ghost && styles.ghost,
      ]}
    >
      <Text style={[script === 'ar' ? styles.ar : styles.he, { color: c.text }]}>{t.text}</Text>
      {t.translit ? <Text style={[styles.tr, { color: c.textSecondary }]}>{t.translit}</Text> : null}
    </View>
  );
  // The answer is written on a notebook line (docs/plans/2026-10-ui-redesign.md §6): a rule under the row, tinted with
  // the verdict after "בדיקה"; a second, fainter rule below shows where a long answer continues.
  const rule = verdict === 'correct' ? c.success : verdict === 'wrong' ? c.error : verdict === 'almost' ? c.warning : c.border;

  return (
    <View style={styles.wrap}>
      <View
        style={[styles.answerRow, { borderBottomColor: rule, backgroundColor: rowTint }, dragging !== undefined && styles.raised]}
        onLayout={(e) => {
          rowHeight.current = e.nativeEvent.layout.height;
        }}
        accessibilityLabel={`תשובה: ${placed.map((i) => tiles[i]!.text).join(' ')}`}
        testID="answer-row"
      >
        {placed.map((idx, n) => (
          <FlyIn key={idx} onLayout={(e) => rects.current.set(idx, e.nativeEvent.layout)} lifted={dragging === idx}>
            <RNAnimated.View
              {...responderFor(idx).panHandlers}
              style={[dragging === idx && { transform: [...drag.getTranslateTransform(), { scale: 1.06 }] }, webNoSelect]}
            >
              <FocusPressable
                ringRadius={radius.tile}
                ringInset={3}
                testID={`answer-tile-${n}`}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityHint="הקשה כפולה מסירה, אפשר גם לגרור"
                accessibilityActions={[
                  { name: 'earlier', label: 'להזיז קודם' },
                  { name: 'later', label: 'להזיז אחר כך' },
                ]}
                onAccessibilityAction={(e) => {
                  const to = e.nativeEvent.actionName === 'earlier' ? n - 1 : n + 1;
                  if (to >= 0 && to < placed.length) emit(moveTo(placed, n, to));
                }}
                onPress={() => emit(placed.filter((p) => p !== idx))}
                style={({ pressed }) => (pressed && !disabled ? styles.pressed : null)}
              >
                {face(tiles[idx]!, false, dragging === idx)}
              </FocusPressable>
            </RNAnimated.View>
          </FlyIn>
        ))}
      </View>
      <View style={[styles.secondRule, { backgroundColor: c.border }]} />
      <View style={styles.bank}>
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

/**
 * A placed tile rises into the answer row from the bank below. React Native's own Animated with the native driver, never a
 * Reanimated `entering` animation, which on Android can leave a button drawn away from its touch target (nativeLayoutRules).
 */
function FlyIn({ children, lifted, onLayout }: { children: ReactNode; lifted: boolean; onLayout: (e: { nativeEvent: { layout: LayoutRectangle } }) => void }) {
  const reduceMotion = useReduceMotion();
  const t = useRef(new RNAnimated.Value(reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (!reduceMotion) RNAnimated.spring(t, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [t, reduceMotion]);
  return (
    <RNAnimated.View
      onLayout={onLayout}
      style={[
        { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [36, 0] }) }] },
        lifted ? styles.lifted : null,
      ]}
    >
      {children}
    </RNAnimated.View>
  );
}

/** On the web a mouse drag would otherwise select the tile's text. */
const webNoSelect = Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'grab' } as object) : null;

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: 0.96 }] },
  answerRow: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    gap: space.tileGapH,
    rowGap: space.tileGapV,
    minHeight: 92,
    paddingHorizontal: space.s2,
    paddingTop: space.s3,
    paddingBottom: space.s3,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomWidth: 1.5,
    alignContent: 'flex-end',
    alignItems: 'flex-end',
  },
  // The mockup's two notebook lines, the same grey, a line apart.
  secondRule: { height: 1.5, marginTop: 62, marginBottom: space.s6 },
  // The bank is open paper, its tiles centred under the answer lines (the mockups' sentence builder).
  bank: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    justifyContent: 'center',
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
  lifted: { zIndex: 10, elevation: 6 },
  raised: { zIndex: 5 },
  slot: { borderWidth: 1, borderStyle: 'dashed', borderRadius: radius.tile },
  ar: { fontFamily: type.arS.fontFamily, fontSize: 26, lineHeight: 44, writingDirection: 'rtl' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: 18, lineHeight: 26, writingDirection: 'rtl' },
  tr: { fontFamily: type.trS.fontFamily, fontSize: 12, lineHeight: 16, writingDirection: 'rtl' },
});
