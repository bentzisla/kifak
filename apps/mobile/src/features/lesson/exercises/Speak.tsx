import { otherGenderArabic, resolveGender, sayCandidates, spokenCandidates } from '@app/core';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { lexicon } from '@/data';
import { voiceStore } from '@/data/voice';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { mkRadius,  AppText, Button, mk, mockBg2, space, useTheme } from '@/ui';

import { answerCardSize } from '../answerCardSize';
import { ArabicBlock } from '../components/ArabicBlock';
import { ListenControls } from '../components/ListenControls';
import { AskBubble, Prompt } from '../components/Prompt';
import { RecallFlow, SpeakFlow } from '../components/SpeakFlow';
import { selfOkAnswer, sttAnswer } from '../components/speakRetry';
import { HINT_COST_HE, useGloss } from '../components/WordGloss';
import { lexiconMeaning } from '../text';
import type { ExerciseProps } from '../types';

/** speak: read the target aloud (device speech check, record & compare fallback). */
export function Speak({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak, scrollToEnd }: ExerciseProps<'speak'>) {
  const target = resolveGender(exercise.target, gender);
  const meaning = lexiconMeaning(target.ar, gender);
  useAutoPlayOnce(exercise.target);
  return (
    <View style={styles.wrap}>
      {/* The mockup's speaking screen: the request in a speech bubble, the Arabic large and bare under it, the mic. */}
      <AskBubble small sentence={exercise.promptHe ?? '{אמור|אמרי} בקול'} glossable={exercise.promptHe !== undefined} />
      <View style={styles.target} testID="speak-target">
        <ArabicBlock text={exercise.target} gender={gender} showTranslit={showTranslit} size={answerCardSize(target.ar)} glossable />
        {meaning ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {meaning}
          </AppText>
        ) : null}
      </View>
      <SpeakFlow
        nativeAudio={exercise.target}
        expected={[target.ar]}
        score={spokenCandidates([target.ar], lexicon)}
        rivals={otherGenderArabic([exercise.target], gender)}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onGrow={scrollToEnd}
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
export function SayHeToAr({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak, scrollToEnd }: ExerciseProps<'say_he_to_ar'>) {
  const [revealed, setRevealed] = useState(false);
  const target = resolveGender(exercise.target, gender);
  const expected = [target.ar, ...(exercise.alsoAccept ?? []).map((t) => resolveGender(t, gender).ar)];
  return (
    <View style={styles.wrap}>
      <AskBubble instruction="איך אומרים בערבית?" sentence={exercise.promptHe} testID="say-prompt" />
      <RecallFlow
        // Drawn under what was heard, at a size that keeps a sentence to about two lines (Ben's report 2026-10-24).
        answer={
          <View style={[styles.card, styles.answerCard]} testID="say-answer">
            <ArabicBlock text={exercise.target} gender={gender} showTranslit={showTranslit} size={answerCardSize(target.ar)} glossable />
          </View>
        }
        nativeAudio={exercise.target}
        expected={expected}
        score={sayCandidates(expected, { lexicon, addressGender: gender })}
        rivals={otherGenderArabic([exercise.target, ...(exercise.alsoAccept ?? [])], gender)}
        disabled={disabled}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onCantSpeak={onCantSpeak}
        onGrow={scrollToEnd}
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
export function SpeakRespond({ exercise, gender, showTranslit, onAnswerChange, disabled, onCantSpeak, voiceUnitId, scrollToEnd }: ExerciseProps<'speak_respond'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.questionAudio);
  const [revealed, setRevealed] = useState(false);
  const gloss = useGloss();
  const { theme, colorScheme } = useTheme();
  const expected = exercise.expected[0]!;
  return (
    <View style={styles.wrap}>
      <View style={styles.questionCard} testID="question-card">
        <AppText variant="heSmall" color="textSecondary" accessibilityRole="header" style={styles.label}>
          {'מה שמעת? שואלים אותך'}
        </AppText>
        <ListenControls
          muted={!enabled}
          playing={playing}
          label="השמעת השאלה"
          onPlay={() => play(exercise.questionAudio)}
          onSlow={() => play(exercise.questionAudio, { slow: true })}
        />
        <Prompt glossable>{exercise.promptHe}</Prompt>
      </View>
      {revealed ? (
        <View style={[styles.card, styles.hint, { backgroundColor: mockBg2(theme.colors, colorScheme) }]} testID="answer-hint">
          <AppText variant="heSmall" color="textSecondary">
            אפשר לענות:
          </AppText>
          <ArabicBlock text={expected} gender={gender} showTranslit={showTranslit} size="L" glossable />
          {/* Every accepted answer, not only the first: an open question has several (Ben's report 2026-11-22, u33.l5). */}
          {exercise.expected.slice(1, 4).map((other, i) => (
            <View key={i} style={styles.otherAnswer}>
              <AppText variant="heCaption" color="textSecondary">
                או:
              </AppText>
              <ArabicBlock text={other} gender={gender} showTranslit={showTranslit} size="M" glossable />
            </View>
          ))}
          {gloss?.hinted && !disabled ? (
            <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
              {HINT_COST_HE}
            </AppText>
          ) : null}
        </View>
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
        score={spokenCandidates(exercise.expected.map((e) => resolveGender(e, gender).ar), lexicon)}
        rivals={otherGenderArabic(exercise.expected, gender)}
        disabled={disabled}
        onCantSpeak={onCantSpeak}
        onGrow={scrollToEnd}
        onSelfOk={(priorMisses) => onAnswerChange(selfOkAnswer(priorMisses))}
        onStt={(transcript, priorMisses) => onAnswerChange(sttAnswer(transcript, priorMisses))}
        // The unit's final speak_respond: the device keeps the learner's recording (ADR 0016 §4).
        onKeepRecording={voiceUnitId && voiceStore.available() ? (uri) => void voiceStore.keep(voiceUnitId, uri, Date.now()) : undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch', flexGrow: 1, justifyContent: 'center', paddingBottom: 48 },
  card: { alignItems: 'center', gap: space.s3 },
  target: { alignItems: 'center', gap: space.s1, paddingTop: space.s3 },
  answerCard: { alignSelf: 'stretch' },
  questionCard: { alignItems: 'stretch', gap: space.s4 },
  label: { textAlign: 'center' },
  // The revealed answer in the mockup's quiet grey box (`.gbox`).
  hint: { alignSelf: 'stretch', borderRadius: mkRadius(18), padding: mk(12) },
  otherAnswer: { alignItems: 'center', gap: space.s1 },
});
