import { resolveGender, translitAnswerable, type InputMode } from '@app/core';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { useArabicAudio, useAutoPlayOnce } from '@/features/audio';
import { mkFont, mkLine, mkRadius,  AppText, fonts, mk, mockBg2, space, type, useKeyboardInput, useTheme } from '@/ui';

import { answerCardSize } from '../answerCardSize';
import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { CantListenButton } from '../components/CantListenButton';
import { ListenControls } from '../components/ListenControls';
import { Prompt, PromptWithSentence } from '../components/Prompt';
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

/** The script a typed answer is in: Arabic letters only, Hebrew letters only, or undecided (empty, mixed, digits). */
export function typedScript(t: string): InputMode | undefined {
  const ar = /[\u0600-\u06FF]/.test(t);
  const he = /[\u05D0-\u05EA]/.test(t);
  return ar && !he ? 'ar' : he && !ar ? 'translit' : undefined;
}

/** Text field + (optional) mode toggle producing `{kind:'typed', text, mode}`. Also the typed `say` line of a dialogue (ADR 0021). */
export function TypingField({ allowModes, forcedMode, disabled, onAnswerChange, onSubmit, initial }: FieldProps) {
  const { theme, colorScheme } = useTheme();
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

  // An answer typed in the other script is not a wrong answer (Ben, 2026-11-06). Where the field has the switch it is checked
  // in the script it was typed in; where only one script is checked, "בדיקה" waits and a line says what was asked.
  const [offScript, setOffScript] = useState<InputMode | undefined>();
  const emit = (t: string, m: InputMode) => {
    const typed = typedScript(t);
    const other = typed !== undefined && typed !== m ? typed : undefined;
    setOffScript(other);
    if (!t.trim()) onAnswerChange(undefined);
    else if (!other) onAnswerChange({ kind: 'typed', text: t, mode: m });
    else if (allowModes) onAnswerChange({ kind: 'typed', text: t, mode: other });
    else onAnswerChange(undefined);
  };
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
    setOffScript(undefined);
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
          // The mockup's `.gmode`: a small grey track centred over the field, the current mode a white chip.
          style={[styles.toggle, { backgroundColor: mockBg2(c, colorScheme) }]}
        >
          {(['translit', 'ar'] as const).map((m) => (
            <View key={m} testID={`mode-${m}`} style={[styles.half, mode === m && [styles.halfOn, { backgroundColor: c.bg }]]}>
              <AppText variant="heSmall" style={{ color: mode === m ? c.text : c.textSecondary, fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(17) }}>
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
      {offScript ? (
        <AppText testID="typing-off-script" accessibilityLiveRegion="polite" variant="heSmall" style={{ textAlign: 'center', color: c.textSecondary, fontFamily: fonts.fontUi[700], fontSize: mkFont(12), lineHeight: mkLine(17) }}>
          {allowModes
            ? offScript === 'ar'
              ? 'כתבת בערבית, אז נבדוק בערבית'
              : 'כתבת בתעתיק, אז נבדוק בתעתיק'
            : offScript === 'ar'
              ? 'כתבת בערבית, וכאן מבקשים תעתיק בעברית'
              : 'כתבת בעברית, וכאן מבקשים לכתוב בערבית'}
        </AppText>
      ) : null}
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
        <ListenControls
          muted={!enabled}
          playing={playing}
          onPlay={() => play(exercise.audio)}
          onSlow={hideSlowAudio ? undefined : () => play(exercise.audio, { slow: true })}
        />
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
        {/* Sized by its length: a sentence at the size of one word ran to three lines (a learner's report on u34.l14, 2026-12-19). */}
        <ArabicBlock text={exercise.prompt} gender={gender} showTranslit={false} size={answerCardSize(resolveGender(exercise.prompt, gender).ar)} glossable />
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
  toggle: { flexDirection: 'row', alignSelf: 'center', padding: 3, borderRadius: mkRadius(14) },
  half: { minHeight: 32, paddingHorizontal: mk(14), paddingVertical: mk(4), borderRadius: mkRadius(11), alignItems: 'center', justifyContent: 'center' },
  halfOn: { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  // The mockup's `.typed`: an 18-pt-round box, a 1.5 line, 64 pt tall, the Arabic at 22.
  input: { minHeight: mk(52), borderWidth: 1.5, borderRadius: mkRadius(16), paddingHorizontal: mk(14), paddingVertical: mk(10), writingDirection: 'rtl', textAlign: 'auto' },
  inputAr: { fontFamily: type.arM.fontFamily, fontSize: mkFont(22) },
  inputHe: { fontFamily: fonts.fontUi[700], fontSize: mkFont(16) },
});
