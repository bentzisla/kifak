import { heG, resolveGender } from '@app/core';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { mkFont, mkLine, mkRadius,  AppText, FocusPressable, fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { GlossableHebrew, GlossWord } from '../components/WordGloss';
import { gapTranslit, sentenceWordTranslit } from '../gapTranslit';
import { lexiconTranslit, words } from '../text';
import type { ExerciseProps } from '../types';
import { useSectionTranslit } from '../components/useTranslitFade';

/**
 * fill_gap: Arabic sentence with one word replaced by a gap; pick the word that fits. The mockup's `.gfill`: the sentence
 * large and centred, the chosen word in the gap on a yellow highlighter with a line in the unit colour, the meaning under
 * it, and the options as tiles (the sentence builder's) with a grey place where the chosen one was.
 */
export function FillGap({ exercise, gender, showTranslit, onAnswerChange, disabled, result }: ExerciseProps<'fill_gap'>) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [picked, setPicked] = useState<number | undefined>();
  const sentence = resolveGender(exercise.sentence, gender);
  const ws = words(sentence.ar);
  const pickedText = picked !== undefined ? exercise.options[picked] : undefined;
  const tilesTranslit = useSectionTranslit(showTranslit);
  const translit = tilesTranslit ? gapTranslit(sentence.ar, sentence.heTranslit, exercise.gapIndex) : undefined;
  // The word that fills the gap reads as the sentence's own transliteration has it (سكّر of «سكّر الباب» is סַכֵּר, close!,
  // where the lexicon reads سكّر as sugar too); the other options as the lexicon does.
  const gapOwn = sentenceWordTranslit(sentence, exercise.gapIndex);
  const verdictLine = result ? (result.verdict === 'correct' ? c.success : c.error) : c.primary;
  const choose = (i: number) => {
    if (disabled) return;
    setPicked(i);
    onAnswerChange({ kind: 'choice', index: i });
  };

  return (
    <View style={styles.wrap}>
      <Prompt>{'{השלם|השלימי} את המשפט'}</Prompt>
      <View>
        <View style={styles.sentence} accessibilityLabel={sentence.heTranslit}>
          {ws.map((w, i) =>
            i === exercise.gapIndex ? (
              <View
                key={i}
                testID="gap"
                style={[
                  styles.gap,
                  pickedText
                    ? { backgroundColor: c.mark, borderColor: verdictLine }
                    : { backgroundColor: mockBg2(c, colorScheme), borderColor: 'transparent' },
                ]}
              >
                {pickedText ? (
                  // Plain ink on the highlighter (the mockup's `.gap`): as a glossable word a new word took its purple and
                  // underline, purple on yellow (Ben's report, 2026-11-06).
                  <Text accessibilityLanguage="ar" style={[styles.gapAr, { color: c.onMark }]}>{pickedText}</Text>
                ) : (
                  <Text style={[styles.gapAr, { color: c.text }]}>{'\u2003\u2003'}</Text>
                )}
              </View>
            ) : (
              <GlossWord key={i} token={w} style={[styles.ar, { color: c.text }]} />
            ),
          )}
        </View>
        {translit !== undefined && (
          <AppText variant="trM" color="textSecondary" style={{ textAlign: 'center' }} testID="fill-gap-translit">
            {translit}
          </AppText>
        )}
        {/* A Hebrew word opens its Arabic in this sentence only as a hint that costs that item (ADR 0020 §5). */}
        {exercise.meaningHe ? (
          <View testID="fill-gap-meaning" style={{ alignSelf: 'center', marginTop: mk(4) }}>
            <GlossableHebrew text={heG(exercise.meaningHe, gender)} variant="heSmall" style={{ textAlign: 'center', color: c.textSecondary, fontSize: mkFont(11.5), lineHeight: mkLine(17) }} />
          </View>
        ) : null}
      </View>
      <View style={styles.bank} accessibilityRole="radiogroup">
        {exercise.options.map((o, i) => {
          const used = picked === i;
          const tr = tilesTranslit ? (gapOwn && bare(o) === bare(ws[exercise.gapIndex] ?? '') ? gapOwn : lexiconTranslit(o, gender)) : undefined;
          return (
            <FocusPressable
              key={i}
              ringRadius={mkRadius(14)}
              ringInset={3}
              testID={`option-${i}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: used, disabled }}
              disabled={disabled}
              onPress={() => choose(i)}
              style={({ pressed }) => (pressed && !disabled ? { transform: [{ scale: 0.96 }] } : null)}
            >
              <View style={[styles.tile, { backgroundColor: c.bg, borderColor: c.border }, used && { opacity: 0 }]}>
                <Text style={[styles.tileAr, { color: c.text }]}>{o}</Text>
                {tr ? <Text style={[styles.tileTr, { color: c.textSecondary }]}>{tr}</Text> : null}
              </View>
              {used ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: mkRadius(14), backgroundColor: mockBg2(c, colorScheme) }]} /> : null}
            </FocusPressable>
          );
        })}
      </View>
    </View>
  );
}

/** A word without the punctuation it carries. */
const bare = (w: string): string => w.replace(/[^\p{L}\p{M}]/gu, '');

const styles = StyleSheet.create({
  wrap: { gap: mk(22), alignSelf: 'stretch' },
  sentence: { flexDirection: rowFromRight, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: mk(6), rowGap: mk(6), marginTop: mk(10) },
  // `.gap`: radius 12, 0 10 padding, a 2-pt line in the unit colour (after "בדיקה", the verdict's colour).
  gap: { minWidth: mk(62), minHeight: mk(40), paddingHorizontal: mk(10), borderRadius: mkRadius(12), borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  ar: { fontFamily: fonts.fontAr[500], fontSize: mkFont(23.5), lineHeight: Math.round(mk(23.5) * 1.8), writingDirection: 'rtl' },
  gapAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(21.5), lineHeight: Math.round(mk(21.5) * 1.6), writingDirection: 'rtl' },
  bank: { flexDirection: rowFromRight, flexWrap: 'wrap', justifyContent: 'center', gap: mk(7) },
  tile: { minHeight: mk(49) - 2, minWidth: mk(40), paddingTop: mk(4) - 1.5, paddingBottom: mk(5) - 3.5, paddingHorizontal: mk(12), borderRadius: mkRadius(14), borderWidth: 1.5, borderBottomWidth: 3.5, alignItems: 'center', justifyContent: 'center' },
  tileAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(19), lineHeight: Math.round(mk(19) * 1.5), writingDirection: 'rtl' },
  tileTr: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10), lineHeight: mkLine(11), writingDirection: 'rtl' },
});
