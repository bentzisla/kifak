import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated as RNAnimated, PanResponder, Platform, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';

import { mkFont, mkLine,  fonts, FocusPressable, mk, mockBg2, useReduceMotion, useTheme } from '@/ui';

import { rowFromRight } from './layout';
import { useShake } from './useShake';
import type { RetryTile } from '../retryTiles';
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
  /** Smaller tiles and lines, for a dialogue's turn sheet, so the sheet and its button fit on the screen (Ben's report 2026-11-06). */
  compact?: boolean;
  /**
   * The answer as it was missed, shown again (`retryTiles`): its tiles stay placed and the wrong ones are marked. A marked
   * tile taken out leaves its place open, the next tile tapped goes there, and `onChange` waits while a place is open.
   */
  retry?: readonly RetryTile[];
}

/** The answer row at the start: `placed` ids, tile indexes and (negative) open places, and the marked tiles. */
function retryRow(tiles: readonly TileSpec[], retry: readonly RetryTile[] | undefined) {
  const placed: number[] = [];
  const wrong = new Map<number, boolean>();
  for (const [n, r] of (retry ?? []).entries()) {
    const i = r === null ? -1 - n : tiles.findIndex((t, k) => t.text === r.text && !placed.includes(k));
    if (r !== null && i < 0) continue;
    placed.push(i);
    if (r?.wrong) wrong.set(i, r.leavesGap);
  }
  return { placed, wrong };
}

/**
 * Tap-to-move tile builder. A tapped bank tile flies up to the answer row (leaving a dotted slot in the bank so
 * the layout does not jump); tapping a placed tile returns it. A placed tile can also be dragged: dropped on another
 * placed tile it takes that place, dropped below the answer row it goes back to the bank (Ben, 2026-11-04; screen
 * readers get "move earlier" / "move later" actions). Both rows start at the RIGHT edge.
 * testIDs: bank `tile-<i>` (i = index in the displayed bank), placed `answer-tile-<n>`.
 */
export function TileBuilder({ tiles, script, disabled, onChange, verdict, compact = false, retry }: Props) {
  const line = compact ? LINE_COMPACT : LINE;
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [rowH, setRowH] = useState(0);
  // placed: indices into `tiles`, in placement order; a negative id is an open place (`retry`).
  const [start] = useState(() => retryRow(tiles, retry));
  const [placed, setPlaced] = useState<number[]>(start.placed);
  const [wrong, setWrong] = useState(start.wrong);
  const gapWidths = useRef(new Map<number, number>()).current;
  const nextGap = useRef(-1000);

  const emit = (next: number[]) => {
    setPlaced(next);
    onChange(next.length && next.every((i) => i >= 0) ? next.map((i) => tiles[i]!.text) : undefined);
  };
  /** Puts bank tile `i` in the first open place, else at the end. */
  const add = (i: number) => {
    const gap = placed.findIndex((p) => p < 0);
    emit(gap < 0 ? [...placed, i] : placed.map((p, n) => (n === gap ? i : p)));
  };
  /** Takes tile `i` out; a marked one with a word missing in its place leaves the place open, as wide as it was. */
  const remove = (list: readonly number[], i: number) => {
    const leavesGap = wrong.get(i);
    if (wrong.has(i)) setWrong((w) => new Map([...w].filter(([k]) => k !== i)));
    if (!leavesGap) return emit(list.filter((p) => p !== i));
    const gap = nextGap.current--;
    gapWidths.set(gap, rects.current.get(i)?.width ?? mk(56));
    emit(list.map((p) => (p === i ? gap : p)));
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
  // Where each bank tile sits (in the bank) and where the bank sits under the answer row: a placed tile flies from its
  // bank place to the row, and a removed one flies back (the motion table's "אריח", 250 ms with a short spring).
  const bankRects = useRef(new Map<number, LayoutRectangle>());
  const bankY = useRef(0);
  const back = useRef(new Map<number, RNAnimated.ValueXY>()).current;
  const backOf = (i: number) => {
    let v = back.get(i);
    if (!v) back.set(i, (v = new RNAnimated.ValueXY({ x: 0, y: 0 })));
    return v;
  };
  const reduceMotion = useReduceMotion();
  const fromBank = (i: number) => {
    const b = bankRects.current.get(i);
    return b ? { x: b.x, y: bankY.current + b.y } : undefined;
  };
  /** Takes tile `i` out of the answer: it flies back from where it stood in the row to its place in the bank. */
  const flyBack = (i: number) => {
    const row = rects.current.get(i);
    const b = bankRects.current.get(i);
    if (!row || !b || reduceMotion) return;
    const v = backOf(i);
    v.setValue({ x: row.x - b.x, y: row.y - (bankY.current + b.y) });
    RNAnimated.spring(v, { toValue: { x: 0, y: 0 }, useNativeDriver: true, speed: 20, bounciness: 5 }).start();
  };
  const drag = useRef(new RNAnimated.ValueXY()).current;

  const drop = (idx: number, dx: number, dy: number) => {
    const from = rects.current.get(idx);
    const list = placedRef.current;
    if (!from) return;
    const x = from.x + from.width / 2 + dx;
    const y = from.y + from.height / 2 + dy;
    if (y > rowHeight.current + 24) {
      remove(list, idx);
      return;
    }
    const target = dropTarget(
      list.map((i) => rects.current.get(i)),
      x,
      y,
    );
    // Dropped on an open place, the tile fills it.
    const next =
      target === undefined
        ? list
        : list[target]! < 0
          ? list.flatMap((p) => (p === idx ? [] : p === list[target] ? [idx] : [p]))
          : moveTo(list, list.indexOf(idx), target);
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
  const face = (t: TileSpec, ghost?: boolean, lifted?: boolean, bad?: boolean) => (
    <View
      style={[
        styles.tile,
        compact && styles.tileCompact,
        { backgroundColor: c.bg, borderColor: lifted ? c.primary : c.border, borderBottomColor: lifted ? c.primary : c.border },
        bad && { backgroundColor: c.errorSoft, borderColor: c.error, borderBottomColor: c.error },
        ghost && styles.ghost,
      ]}
    >
      <Text style={[script === 'ar' ? styles.ar : styles.he, compact && script === 'ar' && styles.arCompact, { color: bad ? c.onErrorSoft : c.text }]}>{t.text}</Text>
      {t.translit ? <Text style={[styles.tr, { color: c.textSecondary }]}>{t.translit}</Text> : null}
    </View>
  );
  // The answer is written on notebook lines (the mockup's `.ansline`): a rule every mk(51), at least two, more as the
  // answer wraps; after "בדיקה" the rules take the verdict's colour.
  const rule = verdict === 'correct' ? c.success : verdict === 'wrong' ? c.error : verdict === 'almost' ? c.warning : c.border;
  const lines = Math.max(2, Math.round(rowH / line));
  // A wrong answer shakes the lines (the mockup's `.ansline.shake`).
  const shakeX = useShake(verdict === 'wrong');
  return (
    <View style={styles.wrap}>
      <RNAnimated.View
        style={[styles.answerRow, compact && { minHeight: line * 2, rowGap: line - mk(40) }, styles.raised, { transform: [{ translateX: shakeX }] }]}
        onLayout={(e) => {
          rowHeight.current = e.nativeEvent.layout.height;
          setRowH(e.nativeEvent.layout.height);
        }}
        accessibilityLabel={`תשובה: ${placed.map((i) => tiles[i]?.text ?? 'מקום ריק').join(' ')}`}
        testID="answer-row"
      >
        {Array.from({ length: lines }, (_, k) => (
          <View key={`rule-${k}`} pointerEvents="none" style={[styles.rule, { top: line * (k + 1) - RULE, backgroundColor: rule }]} />
        ))}
        {placed.map((idx, n) => idx < 0 ? (
          <FocusPressable
            key={idx}
            ringRadius={TILE_RADIUS}
            testID={`answer-gap-${n}`}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel="מקום ריק, המילה הבאה נכנסת לכאן"
            accessibilityHint="הקשה כפולה סוגרת את המקום"
            onLayout={(e) => rects.current.set(idx, e.nativeEvent.layout)}
            onPress={() => emit(placed.filter((p) => p !== idx))}
          >
            <View style={[styles.gap, compact && styles.gapCompact, { width: gapWidths.get(idx) ?? mk(56), borderColor: c.primary }]} />
          </FocusPressable>
        ) : (
          <FlyIn key={idx} from={fromBank(idx)} onLayout={(e) => rects.current.set(idx, e.nativeEvent.layout)} lifted={dragging === idx}>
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
                accessibilityLabel={wrong.has(idx) ? `${tiles[idx]!.text}, לא מתאימה כאן` : undefined}
                accessibilityHint="הקשה כפולה מסירה, אפשר גם לגרור"
                accessibilityActions={[
                  { name: 'earlier', label: 'להזיז קודם' },
                  { name: 'later', label: 'להזיז אחר כך' },
                ]}
                onAccessibilityAction={(e) => {
                  const to = e.nativeEvent.actionName === 'earlier' ? n - 1 : n + 1;
                  if (to >= 0 && to < placed.length) emit(moveTo(placed, n, to));
                }}
                onPress={() => {
                  flyBack(idx);
                  remove(placed, idx);
                }}
                style={({ pressed }) => (pressed && !disabled ? styles.pressed : null)}
              >
                {face(tiles[idx]!, false, dragging === idx, wrong.has(idx))}
              </FocusPressable>
            </RNAnimated.View>
          </FlyIn>
        ))}
      </RNAnimated.View>
      <View style={[styles.bank, compact && { marginTop: mk(10), gap: mk(5) }]} onLayout={(e) => (bankY.current = e.nativeEvent.layout.y)}>
        {tiles.map((t, i) => {
          const used = placedSet.has(i);
          return (
            <View key={i} onLayout={(e) => bankRects.current.set(i, e.nativeEvent.layout)}>
            {/* The mockup's `.ghost`: a filled grey place where the tile was, so it is clear where it goes back. */}
            {used && <View style={[StyleSheet.absoluteFill, styles.slot, { backgroundColor: mockBg2(c, colorScheme) }]} />}
            <RNAnimated.View style={{ transform: backOf(i).getTranslateTransform() }}>
            <FocusPressable
              ringRadius={TILE_RADIUS}
              ringInset={3}
              testID={`tile-${i}`}
              disabled={disabled || used}
              accessibilityRole="button"
              accessibilityHint="הקשה כפולה מוסיפה לתשובה"
              accessibilityState={{ disabled: used }}
              onPress={() => add(i)}
              // A tile gives a little under the finger (R10, docs/plans/2026-10-ui-redesign.md §4.4).
              style={({ pressed }) => (pressed && !disabled && !used ? styles.pressed : null)}
            >
              {used ? <View style={{ opacity: 0 }}>{face(t)}</View> : face(t)}
            </FocusPressable>
            </RNAnimated.View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * A placed tile flies from its place in the bank up to its place in the answer row with a short spring (the mockup's
 * "אריח עף לשורה בקפיץ, משאיר צל"). It is drawn only once its row position is known, so it never flashes in place first.
 * React Native's own Animated with the native driver, never a Reanimated `entering` animation, which on Android can leave a
 * button drawn away from its touch target (nativeLayoutRules); the motion ends at the tile's own layout position.
 */
function FlyIn({
  children,
  lifted,
  from,
  onLayout,
}: {
  children: ReactNode;
  lifted: boolean;
  from?: { x: number; y: number };
  onLayout: (e: { nativeEvent: { layout: LayoutRectangle } }) => void;
}) {
  const reduceMotion = useReduceMotion();
  const xy = useRef(new RNAnimated.ValueXY({ x: 0, y: 0 })).current;
  const [shown, setShown] = useState(false);
  const started = useRef(false);
  return (
    <RNAnimated.View
      onLayout={(e) => {
        onLayout(e);
        if (started.current) return;
        started.current = true;
        const l = e.nativeEvent.layout;
        if (from && !reduceMotion) {
          xy.setValue({ x: from.x - l.x, y: from.y - l.y });
          RNAnimated.spring(xy, { toValue: { x: 0, y: 0 }, useNativeDriver: true, speed: 20, bounciness: 6 }).start();
        }
        setShown(true);
      }}
      style={[{ opacity: shown ? 1 : 0, transform: xy.getTranslateTransform() }, lifted ? styles.lifted : styles.flying]}
    >
      {children}
    </RNAnimated.View>
  );
}

/** On the web a mouse drag would otherwise select the tile's text. */
const webNoSelect = Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'grab' } as object) : null;

/** One notebook line: a tile row is mk(49) tall and sits on a 2-pt rule (the mockup's 51-px repeating gradient). */
const LINE = mk(51);
const LINE_COMPACT = mk(42);
const RULE = 2;
const TILE_RADIUS = 12;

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
  tileCompact: { minHeight: mk(40) - 2, paddingTop: 1, paddingBottom: 0, paddingHorizontal: mk(10) },
  arCompact: { fontSize: mkFont(18), lineHeight: Math.round(mk(18) * 1.35) },
  gap: { height: mk(49), borderRadius: TILE_RADIUS, borderWidth: 1.5, borderStyle: 'dashed' },
  gapCompact: { height: mk(40) },
  ghost: { opacity: 0.4 },
  lifted: { zIndex: 10, elevation: 6 },
  flying: { zIndex: 2 },
  raised: { zIndex: 5 },
  slot: { borderRadius: TILE_RADIUS },
  ar: { fontFamily: fonts.fontAr[500], fontSize: mkFont(19), lineHeight: Math.round(mk(19) * 1.5), writingDirection: 'rtl' },
  he: { fontFamily: fonts.fontUi[700], fontSize: mkFont(15), lineHeight: mkLine(24), writingDirection: 'rtl' },
  tr: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10), lineHeight: mkLine(11), writingDirection: 'rtl' },
});
