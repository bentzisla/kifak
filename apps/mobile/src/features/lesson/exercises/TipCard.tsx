import { letterForms, letterOfCardTitle } from '@app/core';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, space, useTheme } from '@/ui';

import { CardFeedbackButtons } from '../components/CardFeedback';
import { ExampleRows } from '../components/ExampleRows';
import { rowFromRight } from '../components/layout';
import { TipBody } from '../components/TipBody';
import { TipBox } from '../components/TipBox';
import { arTextsOf } from '../inlineTranslit';
import type { ExerciseProps } from '../types';

/**
 * A short "why is it said like this" card (ADR 0004). Ungraded: "המשך" moves on, so it is always skippable.
 * In a reading unit, a card titled with a letter alone (`{ar:ب} היא בּ`) is that letter's card (ADR 0025 §10): the letter
 * comes first, large, with its shapes in a word, then the explanation and the examples.
 */
export function TipCard({ exercise, gender, cardRef, readingDrill }: ExerciseProps<'tip_card'>) {
  const letter = readingDrill ? letterOfCardTitle(exercise.titleHe) : undefined;
  // The examples' own transliteration wins for the Arabic the text quotes (سكّر of the card that teaches سكّر = close!).
  const examples = useMemo(() => arTextsOf(exercise.examples ?? []), [exercise]);
  return (
    <ScrollView contentContainerStyle={styles.wrap} testID="tip-card">
      {letter ? <LetterShapes letter={letter} /> : null}
      <TipBox tag={letter ? 'אות חדשה' : 'כדאי לדעת'} title={exercise.titleHe}>
        <TipBody text={exercise.bodyHe} color="textSecondary" context={examples} />
        <ExampleRows examples={exercise.examples ?? []} gender={gender} />
      </TipBox>
      {cardRef ? <CardFeedbackButtons cardRef={cardRef} /> : null}
    </ScrollView>
  );
}

/** The letter, large, and below it each shape it takes in a word, labelled in Hebrew (right to left: alone first). */
function LetterShapes({ letter }: { letter: string }) {
  const c = useTheme().theme.colors;
  const forms = letterForms(letter);
  return (
    <View style={styles.letterWrap} testID="letter-card">
      <AppText variant="arHero" style={styles.bigLetter} accessibilityLabel={`האות ${letter}`}>
        {letter}
      </AppText>
      <View style={styles.forms}>
        {forms.map((f) => (
          <View key={f.whereHe} style={[styles.form, { borderColor: c.border, backgroundColor: c.surface }]}>
            <AppText variant="arL" style={styles.formText}>
              {f.text}
            </AppText>
            <AppText variant="heSmall" color="textSecondary" style={styles.formLabel}>
              {f.whereHe}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4 },
  letterWrap: { alignItems: 'center', gap: space.s3 },
  bigLetter: { fontSize: 110, lineHeight: 190, textAlign: 'center' },
  forms: { flexDirection: rowFromRight, justifyContent: 'center', gap: space.s2, flexWrap: 'wrap' },
  form: { alignItems: 'center', borderWidth: 1, borderRadius: 12, paddingHorizontal: space.s3, paddingVertical: space.s1, minWidth: 64 },
  formText: { textAlign: 'center' },
  formLabel: { textAlign: 'center' },
});
