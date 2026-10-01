import { resolveGender } from '@app/core';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppText, space, type, useTheme } from '@/ui';

import { ChoiceList } from '../components/ChoiceList';
import { rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { lexiconTranslit, words } from '../text';
import type { ExerciseProps } from '../types';

/** fill_gap: Arabic sentence with one word replaced by a gap; pick the word that fits. */
export function FillGap({ exercise, gender, showTranslit, onAnswerChange, disabled, result }: ExerciseProps<'fill_gap'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [picked, setPicked] = useState<number | undefined>();
  const sentence = resolveGender(exercise.sentence, gender);
  const ws = words(sentence.ar);
  const pickedText = picked !== undefined ? exercise.options[picked] : undefined;

  return (
    <View style={styles.wrap}>
      <Prompt>השלימו את המשפט</Prompt>
      <View style={styles.sentence} accessibilityLabel={sentence.heTranslit}>
        {ws.map((w, i) =>
          i === exercise.gapIndex ? (
            <View key={i} testID="gap" style={[styles.gap, { borderColor: pickedText ? c.primary : c.outline, backgroundColor: pickedText ? c.primarySoft : c.bgSunken }]}>
              <Text style={[styles.ar, { color: c.text }]}>{pickedText ?? '     '}</Text>
            </View>
          ) : (
            <Text key={i} style={[styles.ar, { color: c.text }]}>
              {w}
            </Text>
          ),
        )}
      </View>
      {showTranslit && (
        <AppText variant="trM" color="textSecondary" style={{ textAlign: 'center' }}>
          {sentence.heTranslit}
        </AppText>
      )}
      <ChoiceList
        items={exercise.options.map((o, i) => ({
          key: String(i),
          node: (
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.ar, { color: c.text }]}>{o}</Text>
              {showTranslit && lexiconTranslit(o, gender) ? (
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
