import { Pressable, StyleSheet, View } from 'react-native';

import { lexicon } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, fonts, mk, space } from '@/ui';

import { GlossableHebrew, HINT_COST_HE, useGloss } from '../components/WordGloss';

import { ArabicBlock } from '../components/ArabicBlock';
import { CantListenButton } from '../components/CantListenButton';
import { ChoiceList } from '../components/ChoiceList';
import { ListenControls } from '../components/ListenControls';
import { Prompt } from '../components/Prompt';
import type { ExerciseProps } from '../types';
import { textAlignStart } from '../components/layout';

/** listen_select (audio -> Hebrew option) and read_select (Arabic text -> Hebrew option). */
export function ListenSelect({ exercise, gender, showTranslit, onAnswerChange, disabled, result, onCantListen, hideSlowAudio }: ExerciseProps<'listen_select'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.prompt);
  const promptText = typeof exercise.prompt === 'string' ? lexicon[exercise.prompt]?.text : exercise.prompt;
  // ADR 0020 §2: the text of what was said is a hint before the answer (its words can then be tapped); after it, it is shown.
  const gloss = useGloss();
  const textShown = !!promptText && (!!result || !!gloss?.hinted);
  return (
    <View style={styles.wrap}>
      <Prompt>מה שמעת?</Prompt>
      <View style={styles.audio}>
        <ListenControls
          muted={!enabled}
          playing={playing}
          onPlay={() => play(exercise.prompt)}
          onSlow={hideSlowAudio ? undefined : () => play(exercise.prompt, { slow: true })}
        />
        {textShown ? <ArabicBlock text={promptText!} gender={gender} showTranslit={showTranslit} size="M" glossable bothForms /> : null}
        {!textShown && promptText && gloss?.takeHint && !disabled ? (
          <Pressable
            onPress={gloss.takeHint}
            accessibilityRole="button"
            accessibilityLabel={`רמז: הצגת הטקסט. ${HINT_COST_HE}`}
            testID="listen-show-text"
            hitSlop={8}
            style={styles.hint}
          >
            <AppText variant="heCaption" color="primary" style={{ textDecorationLine: 'underline' }}>
              רמז: הצגת הטקסט
            </AppText>
          </Pressable>
        ) : null}
        {gloss?.hinted && !result ? (
          <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
            {HINT_COST_HE}
          </AppText>
        ) : null}
      </View>
      <ChoiceList
        items={exercise.options.map((o, i) => ({
          key: String(i),
          node: <GlossableHebrew text={o} variant="heBody" style={OPTION_HE} asPhrase />,
        }))}
        disabled={disabled}
        correctIndex={result ? exercise.answer : undefined}
        onChange={(index) => onAnswerChange({ kind: 'choice', index })}
      />
      <CantListenButton onPress={onCantListen} disabled={disabled} />
    </View>
  );
}

export function ReadSelect({ exercise, gender, showTranslit, onAnswerChange, disabled, result, readingDrill }: ExerciseProps<'read_select'>) {
  return (
    <View style={styles.wrap}>
      <Prompt>{readingDrill ? 'איך קוראים את זה?' : 'מה זה אומר?'}</Prompt>
      <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={showTranslit} size="XL" glossable bothForms />
      <ChoiceList
        items={exercise.options.map((o, i) => ({ key: String(i), node: <GlossableHebrew text={o} variant="heBody" style={OPTION_HE} asPhrase /> }))}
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
  hint: { paddingVertical: space.s2, paddingHorizontal: space.s3 },
});

/** The mockup's `.gopt` text: 14 pt bold, at the start edge. */
const OPTION_HE = { textAlign: textAlignStart, fontFamily: fonts.fontUi[700], fontSize: mk(14), lineHeight: mk(20) } as const;
