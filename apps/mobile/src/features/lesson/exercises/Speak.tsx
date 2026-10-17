import { resolveGender } from '@app/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Button, Card, space } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { Prompt } from '../components/Prompt';
import { SpeakFlow } from '../components/SpeakFlow';
import { lexiconMeaning } from '../text';
import type { ExerciseProps } from '../types';

/** speak: read the target aloud (device speech check, record & compare fallback). */
export function Speak({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak }: ExerciseProps<'speak'>) {
  const target = resolveGender(exercise.target, gender);
  const meaning = lexiconMeaning(target.ar);
  useAutoPlayOnce(exercise.target);
  return (
    <View style={styles.wrap}>
      <Prompt glossable={exercise.promptHe !== undefined}>{exercise.promptHe ?? 'אמרו בקול'}</Prompt>
      <Card variant="raised" style={styles.card}>
        <ArabicBlock text={exercise.target} gender={gender} showTranslit={showTranslit} size="XL" glossable />
        {meaning ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {meaning}
          </AppText>
        ) : null}
      </Card>
      <SpeakFlow
        nativeAudio={exercise.target}
        expected={[target.ar]}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onSelfOk={() => onAnswerChange({ kind: 'self', ok: true })}
        onStt={(transcript) => onAnswerChange({ kind: 'stt', transcript })}
      />
    </View>
  );
}

/**
 * speak_respond: hear a question, think of the answer, say it. The question is the focus (a labelled card with a big
 * play button, then the situation / instruction); the expected answer stays hidden until the learner asks for it
 * ("הצגת תשובה"), so they have to produce it themselves. The native clip of the answer is hidden with it.
 */
export function SpeakRespond({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak }: ExerciseProps<'speak_respond'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.questionAudio);
  const [revealed, setRevealed] = useState(false);
  const expected = exercise.expected[0]!;
  return (
    <View style={styles.wrap}>
      <Card variant="raised" style={styles.questionCard} testID="question-card">
        <AppText variant="heCaption" color="textSecondary" accessibilityRole="header">
          מה שמעתם? שואלים אתכם
        </AppText>
        <View style={styles.question}>
          <AudioButton size="xl" muted={!enabled} playing={playing} onPress={() => play(exercise.questionAudio)} testID="audio" label="השמעת השאלה" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.questionAudio, { slow: true })} testID="audio-slow" />
        </View>
        <Prompt glossable>{exercise.promptHe}</Prompt>
      </Card>
      {revealed ? (
        <Card variant="raised" style={styles.card} testID="answer-hint">
          <AppText variant="heSmall" color="textSecondary">
            אפשר לענות:
          </AppText>
          <ArabicBlock text={expected} gender={gender} showTranslit={showTranslit} size="L" glossable />
        </Card>
      ) : (
        !disabled && (
          <Button
            title="הצגת תשובה"
            variant="secondary"
            size="sm"
            testID="show-answer"
            accessibilityHint="מציג את התשובה המוצעת. עדיף קודם לנסות לענות בעצמכם"
            onPress={() => setRevealed(true)}
          />
        )
      )}
      <SpeakFlow
        nativeAudio={expected}
        hideNative={!revealed}
        expected={exercise.expected.map((e) => resolveGender(e, gender).ar)}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onSelfOk={() => onAnswerChange({ kind: 'self', ok: true })}
        onStt={(transcript) => onAnswerChange({ kind: 'stt', transcript })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  card: { alignItems: 'center', gap: space.s3 },
  questionCard: { alignItems: 'stretch', gap: space.s4 },
  question: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.s5 },
});
