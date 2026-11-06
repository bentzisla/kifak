import { bothGenders, heG } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { AppText, FocusPressable, Icon, fonts, mk, useTheme } from '@/ui';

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
export function MatchPairs({ exercise, gender, showTranslit, onAnswerChange, disabled, readingDrill }: ExerciseProps<'match_pairs'>) {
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
  // Every tile in both columns keeps one height so the rows line up, and it grows to the tallest tile (a long phrase
  // that wraps to two lines of Arabic was clipped at a fixed 92). Tiles get a minHeight, not a height: Android
  // measures text inside a fixed-height box against that height, so measuring the content of a fixed tile never grew it.
  const [cardHeight, setCardHeight] = useState(CARD_MIN_HEIGHT);
  const fit = (e: LayoutChangeEvent) => {
    const tile = Math.ceil(e.nativeEvent.layout.height);
    setCardHeight((h) => (tile > h ? tile : h));
  };

  const resolve = (ai: number, hi: number) => {
    if (ai === hi) {
      correctHaptic();
      // A reading drill (ADR 0025 §10) plays the word once it is matched: before, the sound would give the reading away.
      if (readingDrill) play(exercise.pairs[ai]!.ar);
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
    if (!readingDrill) play(exercise.pairs[i]!.ar);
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
  // The mockup's `.gmatch .m`: a matched pair fades to a small green outline (`.ok`), the chosen card takes the unit colour.
  const style = (side: 'ar' | 'he', i: number) => {
    const state = stateOf(side, i);
    return [
      state === 'idle' ? null : styles.marked,
      {
        backgroundColor: state === 'bad' ? c.errorSoft : state === 'current' ? c.primarySoft : c.bg,
        borderColor: state === 'done' ? c.success : state === 'bad' ? c.error : state === 'current' ? c.primary : c.border,
        opacity: state === 'done' ? 0.28 : 1,
        transform: [{ scale: state === 'done' ? 0.94 : 1 }],
      },
    ];
  };
  const textColor = (side: 'ar' | 'he', i: number) => (stateOf(side, i) === 'done' ? c.success : undefined);
  // A wrong pair still says so by more than its colour (docs/03 §2.5).
  const badge = (side: 'ar' | 'he', i: number) =>
    stateOf(side, i) === 'bad' ? (
      <View style={styles.badge} pointerEvents="none">
        <Icon name="close" size={16} color="error" strokeWidth={2.5} />
      </View>
    ) : null;

  return (
    <View style={styles.wrap}>
      <Prompt>{readingDrill ? '{התאם|התאימי} כל מילה לקריאה שלה' : '{התאם|התאימי} כל מילה לפירוש שלה'}</Prompt>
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
              accessibilityLabel={`${bothGenders(p.ar).heTranslit}, ערבית${matched.has(i) ? ', הותאם' : selAr === i ? ', נבחר' : ''}`}
              onPress={() => pickAr(i)}
              onLayout={fit}
              style={[styles.card, { minHeight: cardHeight }, ...style('ar', i)]}
            >
              <View style={styles.content}>
                <PairArabic text={p.ar} showTranslit={showTranslit} color={textColor('ar', i) ?? c.text} translitColor={textColor('ar', i) ?? c.textSecondary} />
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
              onLayout={fit}
              style={[styles.card, { minHeight: cardHeight }, ...style('he', i)]}
            >
              <View style={styles.content}>
                <AppText variant="heBody" style={{ textAlign: 'center', fontFamily: fonts.fontUi[700], fontSize: mk(14), lineHeight: mk(20), color: textColor('he', i) }}>{heG(exercise.pairs[i]!.he, gender)}</AppText>
              </View>
              {badge('he', i)}
            </FocusPressable>
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * The Arabic face of a tile, at the mockup's size (`.gmatch .ar`, 20px) and with a tight line: the shared ArabicBlock pads
 * its line for vowels in running text, which with the transliteration under it made every tile about 90 tall and five pairs
 * did not fit without scrolling (Ben's report, 2026-11-06). Both gender forms, as before; the transliteration is one small
 * line and the Arabic shrinks rather than wrap past two lines.
 */
function PairArabic({ text, showTranslit, color, translitColor }: { text: Parameters<typeof bothGenders>[0]; showTranslit: boolean; color: string; translitColor: string }) {
  const t = bothGenders(text);
  const ar = showTranslit && t.arVocalized ? t.arVocalized : t.ar;
  return (
    <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
      <Text accessibilityLanguage="ar" numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.75} style={[styles.ar, { color }]}>
        {ar}
      </Text>
      {showTranslit && t.heTranslit ? (
        <Text numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.tr, { color: translitColor }]}>
          {t.heTranslit}
        </Text>
      ) : null}
    </View>
  );
}

/** The tile height when everything fits (Arabic S + transliteration on one line each). */
// The mockup's tile is 50 tall; with a transliteration line under the Arabic it grows to fit (`fit`).
const CARD_MIN_HEIGHT = mk(50);

const styles = StyleSheet.create({
  wrap: { gap: mk(16), alignSelf: 'stretch' },
  cols: { flexDirection: rowFromRight, gap: mk(8) },
  col: { flex: 1, gap: mk(8) },
  card: { alignSelf: 'stretch', borderWidth: 1.5, borderBottomWidth: 3.5, borderRadius: mk(14), paddingHorizontal: mk(8), paddingVertical: mk(4), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  marked: { borderWidth: 2, borderBottomWidth: 2 },
  content: { alignSelf: 'stretch', alignItems: 'center' },
  badge: { position: 'absolute', top: 4, end: 6 },
  ar: { fontFamily: 'NotoNaskhArabic_500Medium', fontSize: mk(20), lineHeight: mk(30), textAlign: 'center', writingDirection: 'rtl' },
  tr: { fontFamily: fonts.fontUi[500], fontSize: mk(11), lineHeight: mk(14), textAlign: 'center' },
});
