import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Card, Icon, space } from '@/ui';

import { CardFeedbackButtons } from '../components/CardFeedback';
import { ExampleRows } from '../components/ExampleRows';
import { rowFromRight } from '../components/layout';
import { markArabic, RLM, TipBody } from '../components/TipBody';
import type { ExerciseProps } from '../types';

/** A short "why is it said like this" card (ADR 0004). Ungraded: "המשך" moves on, so it is always skippable. */
export function TipCard({ exercise, gender, cardRef }: ExerciseProps<'tip_card'>) {
  return (
    <ScrollView contentContainerStyle={styles.wrap} testID="tip-card">
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto' }}>
        רגע של הבנה · אפשר לדלג
      </AppText>
      <Card variant="tip" style={styles.card}>
        <View style={styles.titleRow}>
          <Icon name="lightbulb" size={26} color="primary" />
          <AppText variant="heH2" style={{ flex: 1, textAlign: 'auto' }}>
            {RLM + markArabic(exercise.titleHe)}
          </AppText>
        </View>
        <TipBody text={exercise.bodyHe} relaxed />
      </Card>
      <ExampleRows examples={(exercise.examples ?? [])} gender={gender} />
      {cardRef ? <CardFeedbackButtons cardRef={cardRef} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4 },
  card: { gap: space.s4 },
  titleRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3 },
});
