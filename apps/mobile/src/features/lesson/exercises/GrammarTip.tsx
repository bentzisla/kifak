import { ScrollView, StyleSheet, View } from 'react-native';

import { getUnit } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Card, Icon, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { CardFeedbackButtons } from '../components/CardFeedback';
import { rowFromRight } from '../components/layout';
import { markArabic, RLM, TipBody } from '../components/TipBody';
import type { ExerciseProps } from '../types';

/** grammar_tip carries no data of its own: it shows the unit's `grammarTip` (title, body, examples). */
export function GrammarTip({ gender, lessonId, cardRef }: ExerciseProps<'grammar_tip'>) {
  const unit = getUnit((lessonId ?? '').split('.')[0] ?? '');
  const tip = unit?.grammarTip;
  const { play, enabled } = useArabicAudio();
  if (!tip) return <AppText>אין טיפ לשיעור הזה.</AppText>;
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Card variant="tip" style={styles.card}>
        <View style={styles.titleRow}>
          <Icon name="lightbulb" size={24} color="primary" />
          <AppText variant="heH2" style={{ textAlign: 'auto', flexShrink: 1 }}>
            {RLM + markArabic(tip.titleHe)}
          </AppText>
        </View>
        <TipBody text={tip.bodyHe} />
      </Card>
      {tip.examples.map((ex, i) => (
        <Card key={i} variant="flat" style={styles.example}>
          <AudioButton size="sm" muted={!enabled} onPress={() => play(ex)} testID="example-audio" />
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            {/* Examples carry their own (gendered) translit note in heTranslit, so always show it. */}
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
  card: { gap: space.s3 },
  titleRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3 },
  example: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
});
