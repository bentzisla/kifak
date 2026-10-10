import { resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Card, space } from '@/ui';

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

/** speak_respond: hear a question, answer it aloud (the expected answer is shown as a script). */
export function SpeakRespond({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak }: ExerciseProps<'speak_respond'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.questionAudio);
  const expected = exercise.expected[0]!;
  return (
    <View style={styles.wrap}>
      <Prompt glossable>{exercise.promptHe}</Prompt>
      <View style={styles.question}>
        <AudioButton size="lg" muted={!enabled} playing={playing} onPress={() => play(exercise.questionAudio)} testID="audio" />
        <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.questionAudio, { slow: true })} testID="audio-slow" />
      </View>
      <Card variant="raised" style={styles.card}>
        <AppText variant="heSmall" color="textSecondary">
          אפשר לענות:
        </AppText>
        <ArabicBlock text={expected} gender={gender} showTranslit={showTranslit} size="L" glossable />
      </Card>
      <SpeakFlow
        nativeAudio={expected}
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
  question: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.s5 },
});
