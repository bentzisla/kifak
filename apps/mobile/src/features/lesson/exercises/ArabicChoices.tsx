import type { ArText } from '@app/content-schema';
import { bothGenders, resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { Card, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { Prompt } from '../components/Prompt';
import { GlossableHebrew } from '../components/WordGloss';
import type { ExerciseProps } from '../types';

interface Shared {
  options: ArText[];
  answer: number;
  /** The learner only recognizes the options (translate_select): each shows both gender forms. Audio stays the learner's. */
  bothForms?: boolean;
}

function ArabicChoices({
  options,
  answer,
  bothForms = false,
  gender,
  showTranslit,
  disabled,
  result,
  onAnswerChange,
}: Shared & Pick<ExerciseProps, 'gender' | 'showTranslit' | 'disabled' | 'result' | 'onAnswerChange'>) {
  return (
    <ChoiceList
      items={options.map((o, i) => {
        const r = bothForms ? bothGenders(o) : resolveGender(o, gender);
        return {
          key: String(i),
          audio: o,
          a11y: `${r.heTranslit}, ערבית`,
          node: <ArabicBlock text={o} gender={gender} showTranslit={showTranslit} size={showTranslit ? 'S' : 'M'} glossable asPhrase bothForms={bothForms} />,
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
      <GlossableHebrew text={exercise.promptHe} variant="heH2" style={{ textAlign: 'auto' }} />
      <ArabicChoices options={exercise.options} answer={exercise.answer} bothForms {...rest} />
    </View>
  );
}

/** what_would_you_say: situation card -> pick the right Arabic phrase (what the learner would say: one gender form). */
export function WhatWouldYouSay({ exercise, ...rest }: ExerciseProps<'what_would_you_say'>) {
  return (
    <View style={styles.wrap}>
      <Prompt>{'מה {תגיד|תגידי}?'}</Prompt>
      <Card variant="soft">
        <GlossableHebrew text={exercise.situationHe} variant="heBody" style={{ textAlign: 'auto' }} />
      </Card>
      <ArabicChoices options={exercise.options} answer={exercise.answer} {...rest} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
});
