import type { ArText } from '@app/content-schema';
import { resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { AppText, Card, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { Prompt } from '../components/Prompt';
import type { ExerciseProps } from '../types';

interface Shared {
  options: ArText[];
  answer: number;
}

function ArabicChoices({
  options,
  answer,
  gender,
  showTranslit,
  disabled,
  result,
  onAnswerChange,
}: Shared & Pick<ExerciseProps, 'gender' | 'showTranslit' | 'disabled' | 'result' | 'onAnswerChange'>) {
  return (
    <ChoiceList
      items={options.map((o, i) => {
        const r = resolveGender(o, gender);
        return {
          key: String(i),
          audio: o,
          a11y: `${r.heTranslit}, ערבית`,
          node: <ArabicBlock text={o} gender={gender} showTranslit={showTranslit} size={showTranslit ? 'S' : 'M'} />,
        };
      })}
      disabled={disabled}
      correctIndex={result ? answer : undefined}
      onChange={(index) => onAnswerChange({ kind: 'choice', index })}
    />
  );
}

/** translate_select: Hebrew prompt -> pick the Arabic. */
export function TranslateSelect({ exercise, ...rest }: ExerciseProps<'translate_select'>) {
  return (
    <View style={styles.wrap}>
      <Prompt>איך אומרים:</Prompt>
      <AppText variant="heH2" style={{ textAlign: 'right' }}>
        {exercise.promptHe}
      </AppText>
      <ArabicChoices options={exercise.options} answer={exercise.answer} {...rest} />
    </View>
  );
}

/** what_would_you_say: situation card -> pick the right Arabic phrase. */
export function WhatWouldYouSay({ exercise, ...rest }: ExerciseProps<'what_would_you_say'>) {
  return (
    <View style={styles.wrap}>
      <Prompt>מה תגידו?</Prompt>
      <Card variant="soft">
        <AppText variant="heBody" style={{ textAlign: 'right' }}>
          {exercise.situationHe}
        </AppText>
      </Card>
      <ArabicChoices options={exercise.options} answer={exercise.answer} {...rest} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
});
