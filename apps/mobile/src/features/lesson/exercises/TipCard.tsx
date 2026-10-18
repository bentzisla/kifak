import { ScrollView, StyleSheet, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { AppText, Card, Icon, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { CardFeedbackButtons } from '../components/CardFeedback';
import { rowFromRight } from '../components/layout';
import { markArabic, RLM, TipBody } from '../components/TipBody';
import type { ExerciseProps } from '../types';

/** A short "why is it said like this" card (ADR 0004). Ungraded: "המשך" moves on, so it is always skippable. */
export function TipCard({ exercise, gender, cardRef }: ExerciseProps<'tip_card'>) {
  const { play, enabled } = useArabicAudio();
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
      {(exercise.examples ?? []).map((ex, i) => (
        <Card key={i} variant="flat" style={styles.example}>
          <AudioButton size="sm" muted={!enabled} onPress={() => play(ex)} testID="example-audio" />
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <ArabicBlock text={ex} gender={gender} showTranslit size="M" glossable />
          </View>
        </Card>
      ))}
      {cardRef ? <CardFeedbackButtons cardRef={cardRef} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4 },
  card: { gap: space.s4 },
  titleRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3 },
  example: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
});
