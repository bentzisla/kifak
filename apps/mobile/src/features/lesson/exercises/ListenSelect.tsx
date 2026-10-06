import { StyleSheet, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { space } from '@/ui';

import { GlossableHebrew } from '../components/WordGloss';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { CantListenButton } from '../components/CantListenButton';
import { ChoiceList } from '../components/ChoiceList';
import { Prompt } from '../components/Prompt';
import type { ExerciseProps } from '../types';

/** listen_select (audio -> Hebrew option) and read_select (Arabic text -> Hebrew option). */
export function ListenSelect({ exercise, gender, showTranslit, onAnswerChange, disabled, result, onCantListen, hideSlowAudio }: ExerciseProps<'listen_select'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.prompt);
  const promptText = typeof exercise.prompt === 'string' ? lexicon[exercise.prompt]?.text : exercise.prompt;
  return (
    <View style={styles.wrap}>
      <Prompt>מה שמעתם?</Prompt>
      <View style={styles.audio}>
        <AudioButton size="xl" muted={!enabled} playing={playing} onPress={() => play(exercise.prompt)} testID="audio" />
        {hideSlowAudio ? null : (
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.prompt, { slow: true })} testID="audio-slow" />
        )}
        {result && promptText ? <ArabicBlock text={promptText} gender={gender} showTranslit={showTranslit} size="M" glossable /> : null}
      </View>
      <ChoiceList
        items={exercise.options.map((o, i) => ({
          key: String(i),
          node: <GlossableHebrew text={o} variant="heBody" style={{ textAlign: 'auto' }} asPhrase />,
        }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => onAnswerChange({ kind: 'choice', index })}
      />
      <CantListenButton onPress={onCantListen} disabled={disabled} />
    </View>
  );
}

export function ReadSelect({ exercise, gender, showTranslit, onAnswerChange, disabled, result }: ExerciseProps<'read_select'>) {
  return (
    <View style={styles.wrap}>
      <Prompt>מה זה אומר?</Prompt>
      <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={showTranslit} size="XL" glossable />
      <ChoiceList
        items={exercise.options.map((o, i) => ({ key: String(i), node: <GlossableHebrew text={o} variant="heBody" style={{ textAlign: 'auto' }} asPhrase /> }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => onAnswerChange({ kind: 'choice', index })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s6, alignSelf: 'stretch' },
  audio: { alignItems: 'center', gap: space.s3 },
});
