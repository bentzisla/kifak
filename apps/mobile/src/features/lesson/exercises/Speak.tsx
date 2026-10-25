import { otherGenderArabic, resolveGender } from '@app/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { voiceStore } from '@/data/voice';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, Button, Card, space } from '@/ui';

import { answerCardSize } from '../answerCardSize';
import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { Prompt } from '../components/Prompt';
import { RecallFlow, SpeakFlow } from '../components/SpeakFlow';
import { selfOkAnswer, sttAnswer } from '../components/speakRetry';
import { GlossableHebrew, HINT_COST_HE, useGloss } from '../components/WordGloss';
import { lexiconMeaning } from '../text';
import type { ExerciseProps } from '../types';

/** speak: read the target aloud (device speech check, record & compare fallback). */
export function Speak({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak }: ExerciseProps<'speak'>) {
  const target = resolveGender(exercise.target, gender);
  const meaning = lexiconMeaning(target.ar);
  useAutoPlayOnce(exercise.target);
  return (
    <View style={styles.wrap}>
      <Prompt glossable={exercise.promptHe !== undefined}>{exercise.promptHe ?? '{אמור|אמרי} בקול'}</Prompt>
      <Card variant="raised" style={styles.card}>
        <ArabicBlock text={exercise.target} gender={gender} showTranslit={showTranslit} size={answerCardSize(target.ar)} glossable />
        {meaning ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {meaning}
          </AppText>
        ) : null}
      </Card>
      <SpeakFlow
        nativeAudio={exercise.target}
        expected={[target.ar]}
        rivals={otherGenderArabic([exercise.target], gender)}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onSelfOk={(priorMisses) => onAnswerChange(selfOkAnswer(priorMisses))}
        onStt={(transcript, priorMisses) => onAnswerChange(sttAnswer(transcript, priorMisses))}
      />
    </View>
  );
}

/**
 * say_he_to_ar (ADR 0017): the learner sees only the Hebrew meaning and says the Arabic from memory. No Arabic, transliteration,
 * audio or gloss is on screen before an attempt, and nothing plays on its own. Any attempt (a heard answer, a recording, "הצג
 * תשובה", "לא יודע/ת") reveals the Arabic card; `RecallFlow` plays the model clip once and owns the rest of the flow.
 * A word of the Hebrew prompt opens its Arabic only as a hint that costs that item (ADR 0020 §5).
 */
export function SayHeToAr({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak }: ExerciseProps<'say_he_to_ar'>) {
  const [revealed, setRevealed] = useState(false);
  const target = resolveGender(exercise.target, gender);
  const expected = [target.ar, ...(exercise.alsoAccept ?? []).map((t) => resolveGender(t, gender).ar)];
  return (
    <View style={styles.wrap}>
      <Prompt>איך אומרים בערבית?</Prompt>
      <Card variant="soft" style={styles.promptCard} testID="say-prompt">
        <GlossableHebrew text={exercise.promptHe} variant="heH2" style={{ textAlign: 'center' }} />
      </Card>
      <RecallFlow
        // Drawn under what was heard, at a size that keeps a sentence to about two lines (Ben's report 2026-10-24).
        answer={
          <Card variant="raised" style={[styles.card, styles.answerCard]} testID="say-answer">
            <ArabicBlock text={exercise.target} gender={gender} showTranslit={showTranslit} size={answerCardSize(target.ar)} glossable />
          </Card>
        }
        nativeAudio={exercise.target}
        expected={expected}
        rivals={otherGenderArabic([exercise.target, ...(exercise.alsoAccept ?? [])], gender)}
        disabled={disabled}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onCantSpeak={onCantSpeak}
        onStt={(transcript) => onAnswerChange({ kind: 'stt', transcript })}
        onSelf={(ok) => onAnswerChange({ kind: 'self', ok })}
        onDontKnow={() => {
          setRevealed(true);
          onAnswerChange({ kind: 'dont_know' });
        }}
      />
    </View>
  );
}

/**
 * speak_respond: hear a question, think of the answer, say it. The question is the focus (a labelled card with a big
 * play button, then the situation / instruction); the expected answer stays hidden until the learner asks for it
 * ("הצגת תשובה"), so they have to produce it themselves. The native clip of the answer is hidden with it.
 * Showing it before the check is a hint (I10, ADR 0020 §3): the answer then grades `hard` and is no first-try success.
 */
export function SpeakRespond({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak, voiceUnitId }: ExerciseProps<'speak_respond'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.questionAudio);
  const [revealed, setRevealed] = useState(false);
  const gloss = useGloss();
  const expected = exercise.expected[0]!;
  return (
    <View style={styles.wrap}>
      <Card variant="raised" style={styles.questionCard} testID="question-card">
        <AppText variant="heCaption" color="textSecondary" accessibilityRole="header">
          {'מה שמעת? שואלים אותך'}
        </AppText>
        <View style={styles.question}>
          <AudioButton size="xl" strong muted={!enabled} playing={playing} onPress={() => play(exercise.questionAudio)} testID="audio" label="השמעת השאלה" />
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
          {gloss?.hinted && !disabled ? (
            <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
              {HINT_COST_HE}
            </AppText>
          ) : null}
        </Card>
      ) : (
        !disabled && (
          <Button
            title="הצגת התשובה"
            variant="secondary"
            size="sm"
            testID="show-answer"
            accessibilityHint={`מציג את התשובה המוצעת. ${HINT_COST_HE}`}
            onPress={() => {
              setRevealed(true);
              gloss?.takeHint?.();
            }}
          />
        )
      )}
      <SpeakFlow
        nativeAudio={expected}
        hideNative={!revealed}
        expected={exercise.expected.map((e) => resolveGender(e, gender).ar)}
        rivals={otherGenderArabic(exercise.expected, gender)}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onSelfOk={(priorMisses) => onAnswerChange(selfOkAnswer(priorMisses))}
        onStt={(transcript, priorMisses) => onAnswerChange(sttAnswer(transcript, priorMisses))}
        // The unit's final speak_respond: the device keeps the learner's recording (ADR 0016 §4).
        onKeepRecording={voiceUnitId && voiceStore.available() ? (uri) => void voiceStore.keep(voiceUnitId, uri, Date.now()) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  card: { alignItems: 'center', gap: space.s3 },
  promptCard: { alignItems: 'center' },
  answerCard: { alignSelf: 'stretch' },
  questionCard: { alignItems: 'stretch', gap: space.s4 },
  question: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.s5 },
});
