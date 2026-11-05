import { translitAnswerable, type InputMode } from '@app/core';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { AppText, mk, space, type, useKeyboardInput, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { CantListenButton } from '../components/CantListenButton';
import { Prompt, PromptWithSentence } from '../components/Prompt';
import { alignStart } from '../components/layout';
import { lightHaptic } from '../haptics';
import type { ExerciseProps } from '../types';

interface FieldProps {
  /** Mode switch shown (type_ar / listen_type); type_translit is translit-only. */
  allowModes: boolean;
  forcedMode?: InputMode;
  disabled: boolean;
  onAnswerChange: ExerciseProps['onAnswerChange'];
  onSubmit?: () => void;
  /**
   * What the field starts with when the exercise comes back after a wrong answer: that answer without its marked words
   * (`retryDraft`), so only the wrong words are typed again (Ben, 2026-11-02).
   */
  initial?: { text: string; mode: InputMode };
}

/** Text field + (optional) mode toggle producing `{kind:'typed', text, mode}`. Also the typed `say` line of a dialogue (ADR 0021). */
export function TypingField({ allowModes, forcedMode, disabled, onAnswerChange, onSubmit, initial }: FieldProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  // With transliteration switched on in Settings every field starts in transliteration (Ben, 2026-11-03); otherwise
  // it starts in the mode the learner last switched to.
  const typingInputMode = useAppStore((s) => (s.prefs.translit === true ? 'translit' : s.prefs.typingInputMode));
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  // The draft can go in only in a mode this field offers.
  const start = initial && (forcedMode ?? (allowModes ? initial.mode : 'ar')) === initial.mode ? initial : undefined;
  const [mode, setMode] = useState<InputMode>(forcedMode ?? (allowModes ? (start?.mode ?? typingInputMode) : 'ar'));
  // A trailing space, so the next word typed is a new word.
  const [text, setText] = useState(start ? `${start.text} ` : '');
  const [focused, setFocused] = useState(false);
  // The player lifts its bottom bar above the keyboard only while this field is focused (see ui/keyboardState).
  const keyboard = useKeyboardInput();

  const emit = (t: string, m: InputMode) => onAnswerChange(t.trim() ? { kind: 'typed', text: t, mode: m } : undefined);
  // The draft is an answer like any other: "בדיקה" is enabled at once.
  useEffect(() => {
    if (start) emit(start.text, start.mode);
    // Once, on mount: the field is re-mounted for each showing of the exercise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = () => {
    const next: InputMode = mode === 'ar' ? 'translit' : 'ar';
    void updatePrefs({ typingInputMode: next });
    setMode(next);
    // The field re-mounts (see its key) and the old one may not report its blur.
    keyboard.onBlur();
    setText('');
    onAnswerChange(undefined);
    lightHaptic();
  };

  return (
    <View style={styles.field}>
      {allowModes && (
        <Pressable
          testID="mode-toggle"
          onPress={toggle}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`שיטת הקלדה: ${mode === 'ar' ? 'ערבית' : 'תעתיק'}. הקשה מחליפה`}
          style={[styles.toggle, { alignSelf: alignStart, backgroundColor: c.bg, borderColor: c.border }]}
        >
          {(['ar', 'translit'] as const).map((m) => (
            <View key={m} testID={`mode-${m}`} style={[styles.half, mode === m && { backgroundColor: c.text }]}>
              <AppText variant="heSmall" style={{ color: mode === m ? c.bg : c.textSecondary, fontFamily: mode === m ? 'Heebo_700Bold' : undefined }}>
                {m === 'ar' ? 'ערבית' : 'תעתיק'}
              </AppText>
            </View>
          ))}
        </Pressable>
      )}
      <TextInput
        // Re-mount on mode switch so the platform keyboard (Arabic / Hebrew) re-evaluates.
        key={mode}
        testID="typing-input"
        value={text}
        editable={!disabled}
        onChangeText={(t) => {
          setText(t);
          emit(t, mode);
        }}
        onFocus={() => {
          setFocused(true);
          keyboard.onFocus();
        }}
        onBlur={() => {
          setFocused(false);
          keyboard.onBlur();
        }}
        onSubmitEditing={onSubmit}
        placeholder={mode === 'ar' ? 'הקלדה בערבית' : 'הקלדה בתעתיק עברי'}
        placeholderTextColor={c.textTertiary}
        autoCorrect={false}
        autoCapitalize="none"
        spellCheck={false}
        returnKeyType="done"
        accessibilityLabel={mode === 'ar' ? 'הקלדה בערבית' : 'הקלדה בתעתיק עברי'}
        accessibilityLanguage={mode === 'ar' ? 'ar' : 'he'}
        style={[
          styles.input,
          mode === 'ar' ? styles.inputAr : styles.inputHe,
          { backgroundColor: c.bg, color: c.text, borderColor: focused ? c.textTertiary : c.border },
        ]}
      />
    </View>
  );
}

/** The mode toggle is offered only when the exercise can be checked in Hebrew letters (otherwise it would always grade wrong). */
function canTranslit(exercise: ExerciseProps<'type_ar' | 'listen_type'>['exercise'], gender: ExerciseProps['gender']): boolean {
  return translitAnswerable(exercise, { addressGender: gender, lexicon });
}

/** type_ar: Hebrew sentence -> type the Arabic (or its transliteration). */
export function TypeAr({ exercise, gender, onAnswerChange, disabled, onSubmit, previousTyped }: ExerciseProps<'type_ar'>) {
  return (
    <View style={styles.wrap}>
      <PromptWithSentence instruction="{כתוב|כתבי} בערבית" sentence={exercise.promptHe} />
      <TypingField allowModes={canTranslit(exercise, gender)} disabled={disabled} onAnswerChange={onAnswerChange} onSubmit={onSubmit} initial={previousTyped} />
    </View>
  );
}

/** listen_type: hear it, type what you heard (Arabic or transliteration). */
export function ListenType({ exercise, gender, onAnswerChange, disabled, onSubmit, onCantListen, hideSlowAudio, previousTyped }: ExerciseProps<'listen_type'>) {
  const { play, playing, enabled } = useArabicAudio();
  useAutoPlayOnce(exercise.audio);
  return (
    <View style={styles.wrap}>
      <Prompt>{'מה שמעת? {כתוב|כתבי}'}</Prompt>
      <View style={styles.audio}>
        <AudioButton size="xl" strong muted={!enabled} playing={playing} onPress={() => play(exercise.audio)} testID="audio" />
        {hideSlowAudio ? null : (
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(exercise.audio, { slow: true })} testID="audio-slow" />
        )}
      </View>
      <TypingField allowModes={canTranslit(exercise, gender)} disabled={disabled} onAnswerChange={onAnswerChange} onSubmit={onSubmit} initial={previousTyped} />
      <CantListenButton onPress={onCantListen} disabled={disabled} />
    </View>
  );
}

/** type_translit: Arabic shown -> type its Hebrew transliteration (no mode switch). */
export function TypeTranslit({ exercise, gender, onAnswerChange, disabled, onSubmit, previousTyped }: ExerciseProps<'type_translit'>) {
  const { play, enabled } = useArabicAudio();
  return (
    <View style={styles.wrap}>
      <Prompt>{'{כתוב|כתבי} בתעתיק עברי'}</Prompt>
      <View style={styles.audio}>
        {/* The learner is asked for the transliteration, so it must not be shown here: showTranslit=false. */}
        <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={false} size="XL" glossable />
        <AudioButton size="md" muted={!enabled} onPress={() => play(exercise.prompt)} testID="audio" />
      </View>
      <TypingField allowModes={false} forcedMode="translit" disabled={disabled} onAnswerChange={onAnswerChange} onSubmit={onSubmit} initial={previousTyped} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s5, alignSelf: 'stretch' },
  audio: { alignItems: 'center', gap: space.s3 },
  field: { gap: space.s4, alignSelf: 'stretch' },
  // The mode switch as two short ink pills (as in Settings), and the field as the mockup's white box with a hairline.
  toggle: { flexDirection: 'row', gap: 2, padding: 3, borderRadius: 999, borderWidth: 1 },
  half: { minHeight: 36, minWidth: 44, paddingHorizontal: 12, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  // The mockup's `.typed`: an 18-pt-round box, a 1.5 line, 64 pt tall, the Arabic at 22.
  input: { minHeight: mk(64), borderWidth: 1.5, borderRadius: mk(18), paddingHorizontal: mk(14), paddingVertical: mk(10), writingDirection: 'rtl', textAlign: 'auto' },
  inputAr: { fontFamily: type.arM.fontFamily, fontSize: mk(22) },
  inputHe: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize },
});
