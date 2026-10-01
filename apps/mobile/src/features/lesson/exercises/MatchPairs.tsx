import { resolveGender } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { AppText, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { correctHaptic, wrongHaptic } from '../haptics';
import { seededShuffle } from '../text';
import type { ExerciseProps } from '../types';

/**
 * match_pairs: Arabic column on the right, Hebrew on the left. Pick one card per column; a right pair
 * turns green and stays ticked, a wrong pair flashes red and resets after 500ms. No "בדיקה" button: when all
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

  const style = (side: 'ar' | 'he', i: number) => {
    const done = matched.has(i);
    const bad = flash && flash[side] === i;
    const sel = (side === 'ar' ? selAr : selHe) === i;
    return {
      backgroundColor: done ? c.successSoft : bad ? c.errorSoft : sel ? c.primarySoft : c.surface,
      borderColor: done ? c.success : bad ? c.error : sel ? c.primary : c.border,
      opacity: done ? 0.6 : 1,
    };
  };
  const mark = (side: 'ar' | 'he', i: number) => (matched.has(i) ? '✓ ' : flash && flash[side] === i ? '✕ ' : '');

  return (
    <View style={styles.wrap}>
      <Prompt>התאימו כל מילה לפירוש שלה</Prompt>
      <View style={styles.cols}>
        <View style={styles.col}>
          {exercise.pairs.map((p, i) => (
            <Pressable
              key={`ar-${i}`}
              testID={`pair-ar-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selAr === i, disabled: matched.has(i) }}
              accessibilityLabel={`${resolveGender(p.ar, gender).heTranslit}, ערבית`}
              onPress={() => pickAr(i)}
              style={[styles.card, style('ar', i)]}
            >
              <ArabicBlock text={p.ar} gender={gender} showTranslit={showTranslit} size="S" />
              {mark('ar', i) ? <AppText variant="heCaption">{mark('ar', i)}</AppText> : null}
            </Pressable>
          ))}
        </View>
        <View style={styles.col}>
          {heOrder.map((i) => (
            <Pressable
              key={`he-${i}`}
              testID={`pair-he-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: selHe === i, disabled: matched.has(i) }}
              onPress={() => pickHe(i)}
              style={[styles.card, style('he', i)]}
            >
              <AppText variant="heBody" style={{ textAlign: 'center' }}>{`${mark('he', i)}${exercise.pairs[i]!.he}`}</AppText>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  cols: { flexDirection: rowFromRight, gap: space.s5 },
  col: { flex: 1, gap: space.s4 },
  card: { minHeight: 64, borderWidth: 2, borderRadius: 16, paddingHorizontal: space.s3, paddingVertical: space.s2, alignItems: 'center', justifyContent: 'center' },
});
