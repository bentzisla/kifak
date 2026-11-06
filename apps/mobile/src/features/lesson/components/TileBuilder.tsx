import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated as RNAnimated, PanResponder, Platform, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';

import { fonts, FocusPressable, mk, mockBg2, useReduceMotion, useTheme } from '@/ui';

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
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [rowH, setRowH] = useState(0);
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
  const face = (t: TileSpec, ghost?: boolean, lifted?: boolean) => (
    <View
      style={[
        styles.tile,
        { backgroundColor: c.bg, borderColor: lifted ? c.primary : c.border, borderBottomColor: lifted ? c.primary : c.border },
        ghost && styles.ghost,
      ]}
    >
      <Text style={[script === 'ar' ? styles.ar : styles.he, { color: c.text }]}>{t.text}</Text>
      {t.translit ? <Text style={[styles.tr, { color: c.textSecondary }]}>{t.translit}</Text> : null}
    </View>
  );
  // The answer is written on notebook lines (the mockup's `.ansline`): a rule every mk(51), at least two, more as the
  // answer wraps; after "בדיקה" the rules take the verdict's colour.
  const rule = verdict === 'correct' ? c.success : verdict === 'wrong' ? c.error : verdict === 'almost' ? c.warning : c.border;
  const lines = Math.max(2, Math.round(rowH / LINE));
  return (
    <View style={styles.wrap}>
      <View
        style={[styles.answerRow, dragging !== undefined && styles.raised]}
        onLayout={(e) => {
          rowHeight.current = e.nativeEvent.layout.height;
          setRowH(e.nativeEvent.layout.height);
        }}
        accessibilityLabel={`תשובה: ${placed.map((i) => tiles[i]!.text).join(' ')}`}
        testID="answer-row"
      >
        {Array.from({ length: lines }, (_, k) => (
          <View key={`rule-${k}`} pointerEvents="none" style={[styles.rule, { top: LINE * (k + 1) - RULE, backgroundColor: rule }]} />
        ))}
        {placed.map((idx, n) => (
          <FlyIn key={idx} onLayout={(e) => rects.current.set(idx, e.nativeEvent.layout)} lifted={dragging === idx}>
            <RNAnimated.View
              {...responderFor(idx).panHandlers}
              style={[dragging === idx && { transform: [...drag.getTranslateTransform(), { scale: 1.06 }] }, webNoSelect]}
            >
              <FocusPressable
                ringRadius={TILE_RADIUS}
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
      <View style={styles.bank}>
        {tiles.map((t, i) => {
          const used = placedSet.has(i);
          return (
            <FocusPressable
              key={i}
              ringRadius={TILE_RADIUS}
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
              {/* The mockup's `.ghost`: a filled grey place where the tile was, so it is clear where it goes back. */}
              {used && <View style={[StyleSheet.absoluteFill, styles.slot, { backgroundColor: mockBg2(c, colorScheme) }]} />}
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

/** One notebook line: a tile row is mk(49) tall and sits on a 2-pt rule (the mockup's 51-px repeating gradient). */
const LINE = mk(51);
const RULE = 2;
const TILE_RADIUS = mk(14);

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch' },
  pressed: { transform: [{ scale: 0.96 }] },
  answerRow: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    gap: mk(6),
    rowGap: LINE - mk(49),
    minHeight: LINE * 2,
    alignContent: 'flex-start',
    alignItems: 'flex-start',
  },
  rule: { position: 'absolute', start: 0, end: 0, height: RULE },
  // The bank: open paper, tiles centred under the lines (`.bank`).
  bank: {
    flexDirection: rowFromRight,
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: mk(7),
    marginTop: mk(18),
  },
  // `.tile`: a 1.5 line inside and a 2-pt line under it, so the bottom edge reads a little deeper.
  tile: {
    minHeight: mk(49) - 2,
    minWidth: mk(40),
    // The mockup draws its lines as shadows; here they are borders, so the padding gives back their width.
    paddingTop: mk(4) - 1.5,
    paddingBottom: mk(5) - 3.5,
    paddingHorizontal: mk(12),
    borderRadius: TILE_RADIUS,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghost: { opacity: 0.4 },
  lifted: { zIndex: 10, elevation: 6 },
  raised: { zIndex: 5 },
  slot: { borderRadius: TILE_RADIUS },
  ar: { fontFamily: fonts.fontAr[500], fontSize: mk(21), lineHeight: Math.round(mk(21) * 1.35), writingDirection: 'rtl' },
  he: { fontFamily: fonts.fontUi[700], fontSize: mk(15), lineHeight: mk(24), writingDirection: 'rtl' },
  tr: { fontFamily: fonts.fontUi[400], fontSize: mk(10), lineHeight: mk(11), writingDirection: 'rtl' },
});
