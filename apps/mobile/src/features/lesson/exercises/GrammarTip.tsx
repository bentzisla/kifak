import { useMemo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { getUnit } from '@/data';
import { AppText, space } from '@/ui';

import { CardFeedbackButtons } from '../components/CardFeedback';
import { ExampleRows } from '../components/ExampleRows';
import { TipBody } from '../components/TipBody';
import { TipBox } from '../components/TipBox';
import { arTextsOf } from '../inlineTranslit';
import type { ExerciseProps } from '../types';

/** grammar_tip carries no data of its own: it shows the unit's `grammarTip` (title, body, examples). */
export function GrammarTip({ gender, lessonId, cardRef }: ExerciseProps<'grammar_tip'>) {
  const unit = getUnit((lessonId ?? '').split('.')[0] ?? '');
  const tip = unit?.grammarTip;
  const examples = useMemo(() => arTextsOf(tip?.examples ?? []), [tip]);
  if (!tip) return <AppText>אין טיפ לשיעור הזה.</AppText>;
  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <TipBox title={tip.titleHe}>
        <TipBody text={tip.bodyHe} color="textSecondary" context={examples} />
        <ExampleRows examples={tip.examples} gender={gender} />
      </TipBox>
      {cardRef ? <CardFeedbackButtons cardRef={cardRef} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4 },
});
