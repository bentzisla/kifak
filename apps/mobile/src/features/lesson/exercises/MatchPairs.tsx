import { heG, resolveGender } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { AppText, FocusPressable, Icon, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { correctHaptic, wrongHaptic } from '../haptics';
import { seededShuffle } from '../text';
import type { ExerciseProps } from '../types';

/**
 * match_pairs: Arabic column on the right, Hebrew on the left. Pick one card per column; a right pair
 * stays on screen faded with a check, the card you are matching now keeps a primary bar and a target
 * mark, and a wrong pair flashes red and resets after 500ms. No "בדיקה" button: when all
 * pairs are matched the component reports `{kind:'pairs', mistakes, missedPairs}` and the shell shows feedback.
 * testIDs use the PAIR index for both columns: `pair-ar-<i>` and `pair-he-<i>` belong together
 * (the Hebrew column is shuffled on screen).
 */
export function MatchPairs({ exercise, gender, showTranslit, onAnswerChange, disabled }: ExerciseProps<'match_pairs'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { play } = useArabicAudio();
  const n = exercise.pairs.length;
  const heOrder = useMemo(
    () => seededShuffle(exercise.pairs.map((_, i) => i), exercise.pairs.map((p) => p.he).join('|')),
    [exercise.pairs],
  );
  const [selAr, setSelAr] = useState<number | undefined>();
  const [selHe, setSelHe] = useState<number | undefined>();
  const [matched, setMatched] = useState<ReadonlySet<number>>(new Set());
  const [flash, setFlash] = useState<{ ar: number; he: number } | undefined>();
  const mistakes = useRef(0);
  const missed = useRef(new Set<number>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  // Every tile in both columns keeps one height so the rows line up; it grows to the tallest content (a long phrase
  // that wraps to two lines of Arabic plus its transliteration was clipped at a fixed 92).
  const [cardHeight, setCardHeight] = useState(CARD_MIN_HEIGHT);
  const fit = (e: LayoutChangeEvent) => {
    const needed = Math.ceil(e.nativeEvent.layout.height) + CARD_CHROME;
    setCardHeight((h) => (needed > h ? needed : h));
  };

  const resolve = (ai: number, hi: number) => {
    if (ai === hi) {
      correctHaptic();
      const next = new Set(matched).add(ai);
      setMatched(next);
      setSelAr(undefined);
      setSelHe(undefined);
      if (next.size === n) {
        later(
          () => onAnswerChange({ kind: 'pairs', mistakes: mistakes.current, missedPairs: [...missed.current].sort((a, b) => a - b) }),
          350,
        );
      }
    } else {
      wrongHaptic();
      mistakes.current += 1;
      missed.current.add(ai).add(hi);
      setFlash({ ar: ai, he: hi });
      later(() => {
        setFlash(undefined);
        setSelAr(undefined);
        setSelHe(undefined);
      }, 500);
    }
  };

  const pickAr = (i: number) => {
    if (disabled || matched.has(i) || flash) return;
    play(exercise.pairs[i]!.ar);
    setSelAr(i);
    if (selHe !== undefined) resolve(i, selHe);
  };
  const pickHe = (i: number) => {
    if (disabled || matched.has(i) || flash) return;
    setSelHe(i);
    if (selAr !== undefined) resolve(selAr, i);
  };

  const stateOf = (side: 'ar' | 'he', i: number): 'done' | 'bad' | 'current' | 'idle' => {
    if (matched.has(i)) return 'done';
    if (flash && flash[side] === i) return 'bad';
    if ((side === 'ar' ? selAr : selHe) === i) return 'current';
    return 'idle';
  };
  const style = (side: 'ar' | 'he', i: number) => {
    const state = stateOf(side, i);
    return {
      backgroundColor: state === 'done' ? c.successSoft : state === 'bad' ? c.errorSoft : state === 'current' ? c.primarySoft : c.surface,
      borderColor: state === 'done' ? c.success : state === 'bad' ? c.error : state === 'current' ? c.primary : c.border,
      opacity: state === 'done' ? 0.7 : 1,
    };
  };
  const badge = (side: 'ar' | 'he', i: number) => {
    const state = stateOf(side, i);
    if (state === 'idle') return null;
    const name = state === 'done' ? 'checkCircle' : state === 'current' ? 'target' : 'close';
    const color = state === 'done' ? 'success' : state === 'current' ? 'primary' : 'error';
    return (
      <View style={styles.badge} pointerEvents="none">
        <Icon name={name} size={state === 'current' ? 16 : 18} color={color} strokeWidth={2.5} />
      </View>
    );
  };

  return (
    <View style={styles.wrap}>
      <Prompt>{'{התאם|התאימי} כל מילה לפירוש שלה'}</Prompt>
      <View style={styles.cols}>
        <View style={styles.col}>
          {exercise.pairs.map((p, i) => (
            <FocusPressable
              ringRadius={16}
              ringInset={-2}
              key={`ar-${i}`}
              testID={`pair-ar-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selAr === i, disabled: matched.has(i) }}
              accessibilityLabel={`${resolveGender(p.ar, gender).heTranslit}, ערבית${matched.has(i) ? ', הותאם' : selAr === i ? ', נבחר' : ''}`}
              onPress={() => pickAr(i)}
              style={[styles.card, { height: cardHeight }, style('ar', i)]}
            >
              {stateOf('ar', i) === 'current' ? <View pointerEvents="none" style={[styles.currentBar, { backgroundColor: c.primary }]} /> : null}
              <View onLayout={fit} style={styles.content}>
                <ArabicBlock text={p.ar} gender={gender} showTranslit={showTranslit} size="S" />
              </View>
              {badge('ar', i)}
            </FocusPressable>
          ))}
        </View>
        <View style={styles.col}>
          {heOrder.map((i) => (
            <FocusPressable
              ringRadius={16}
              ringInset={-2}
              key={`he-${i}`}
              testID={`pair-he-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selHe === i, disabled: matched.has(i) }}
              accessibilityLabel={`${heG(exercise.pairs[i]!.he, gender)}${matched.has(i) ? ', הותאם' : selHe === i ? ', נבחר' : ''}`}
              onPress={() => pickHe(i)}
              style={[styles.card, { height: cardHeight }, style('he', i)]}
            >
              {stateOf('he', i) === 'current' ? <View pointerEvents="none" style={[styles.currentBar, { backgroundColor: c.primary }]} /> : null}
              <View onLayout={fit} style={styles.content}>
                <AppText variant="heBody" style={{ textAlign: 'center' }}>{heG(exercise.pairs[i]!.he, gender)}</AppText>
              </View>
              {badge('he', i)}
            </FocusPressable>
          ))}
        </View>
      </View>
    </View>
  );
}

/** The tile height when everything fits (Arabic S + transliteration on one line each). */
const CARD_MIN_HEIGHT = 92;
/** What a tile adds around its content: vertical padding and the 2px border on both sides. */
const CARD_CHROME = space.s2 * 2 + 4;

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  cols: { flexDirection: rowFromRight, gap: space.s5 },
  col: { flex: 1, gap: space.s3 },
  // Same height (cardHeight) and width for every tile in both columns.
  card: { alignSelf: 'stretch', borderWidth: 2, borderRadius: 16, paddingHorizontal: space.s3, paddingVertical: space.s2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  content: { alignSelf: 'stretch', alignItems: 'center' },
  badge: { position: 'absolute', top: 4, end: 6 },
  currentBar: { position: 'absolute', start: 0, top: 10, bottom: 10, width: 6, borderRadius: 3 },
});
