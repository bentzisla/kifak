import { heG, resolveGender } from '@app/core';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppText, Card, space, type, useTheme } from '@/ui';

import { ChoiceList } from '../components/ChoiceList';
import { rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { GlossableHebrew, GlossWord } from '../components/WordGloss';
import { gapTranslit } from '../gapTranslit';
import { lexiconTranslit, words } from '../text';
import type { ExerciseProps } from '../types';
import { useSectionTranslit } from '../components/useTranslitFade';

/** fill_gap: Arabic sentence with one word replaced by a gap; pick the word that fits. */
export function FillGap({ exercise, gender, showTranslit, onAnswerChange, disabled, result }: ExerciseProps<'fill_gap'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [picked, setPicked] = useState<number | undefined>();
  const sentence = resolveGender(exercise.sentence, gender);
  const ws = words(sentence.ar);
  const pickedText = picked !== undefined ? exercise.options[picked] : undefined;
  const tilesTranslit = useSectionTranslit(showTranslit);
  const translit = tilesTranslit ? gapTranslit(sentence.ar, sentence.heTranslit, exercise.gapIndex) : undefined;

  return (
    <View style={styles.wrap}>
      <Prompt>{'{השלם|השלימי} את המשפט'}</Prompt>
      {/* A Hebrew word opens its Arabic in this sentence only as a hint that costs that item (ADR 0020 §5). */}
      {exercise.meaningHe ? (
        <Card variant="soft" testID="fill-gap-meaning">
          <GlossableHebrew text={heG(exercise.meaningHe, gender)} variant="heBody" style={{ textAlign: 'auto' }} />
        </Card>
      ) : null}
      <View style={styles.sentence} accessibilityLabel={sentence.heTranslit}>
        {ws.map((w, i) =>
          i === exercise.gapIndex ? (
            <View key={i} testID="gap" style={[styles.gap, { borderColor: pickedText ? c.primary : c.outline, backgroundColor: pickedText ? c.primarySoft : c.bgSunken }]}>
              {pickedText ? (
                <GlossWord token={pickedText} style={[styles.ar, { color: c.text }]} />
              ) : (
                <Text style={[styles.ar, { color: c.text }]}>     </Text>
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
      <ChoiceList
        items={exercise.options.map((o, i) => ({
          key: String(i),
          node: (
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.ar, { color: c.text }]}>{o}</Text>
              {tilesTranslit && lexiconTranslit(o, gender) ? (
                <AppText variant="trS" color="textSecondary">
                  {lexiconTranslit(o, gender)!}
                </AppText>
              ) : null}
            </View>
          ),
        }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => {
          setPicked(index);
          onAnswerChange({ kind: 'choice', index });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  sentence: { flexDirection: rowFromRight, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: space.s3 },
  gap: { minWidth: 72, minHeight: 56, paddingHorizontal: space.s3, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl' },
});
