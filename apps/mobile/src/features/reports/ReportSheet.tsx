import { PROBLEM_REPORT_LIMITS } from '@app/sync-protocol';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText, Button, PillButton, SheetGrabber, space, surfaceShadow, elevation, useKeyboardHeight, useKeyboardInput, useTheme } from '@/ui';

import { reasonsOf, type ReportTarget } from './build';
import { copy } from './copy';
import { plainHe } from './describe';
import { keyboardLift } from './keyboard';
import { appendToNote, copyableText } from './noteText';
import { rowFromRight } from '../lesson/components/layout';

interface Props {
  target: ReportTarget;
  onClose: () => void;
  onSend: (reason: string, note: string) => void;
}

/**
 * The problem report sheet (ADR 0011 §2 and §3): one reason, an optional note, what is sent, "שליחה" and "ביטול". The same
 * sheet serves an exercise report and a screen report; only the reasons and the line about what is sent differ. Opening,
 * sending and closing it change nothing in a running lesson. Mount it only while it is open.
 *
 * Built like `ExplanationSheet` (which works on Android): the Modal animates itself (no Reanimated `entering` on a view
 * holding touchables: on Android it can leave the touch target at its pre-animation position), the scrim is an
 * absolute sibling, and the buttons are pinned below the scroll area and above the bottom inset. The keyboard is
 * handled by hand (`keyboardLift`): the sheet is raised by what the window did not already give back, so neither the note
 * field nor the buttons end up under the keyboard.
 */
export function ReportSheet({ target, onClose, onSend }: Props) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const reasons = reasonsOf(target);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tipOpen, setTipOpen] = useState(false);
  const tip = target.facts?.tip;
  // What the learner can read here and copy into the note: the tip's text, or the exercise's prompt as the report sends it.
  const question = copyableText(target.facts);
  const scroll = useRef<ScrollView>(null);

  // Android back closes the sheet, not the lesson underneath (registered after the player's own listener, so it runs first).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  const keyboardHeight = useKeyboardHeight();
  const noteKeyboard = useKeyboardInput();
  const [heights, setHeights] = useState({ base: 0, now: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setHeights((prev) => ({ base: Math.max(prev.base, h), now: h }));
  };
  const lift = keyboardLift({ keyboardHeight, baseHeight: heights.base, height: heights.now });

  const sentLine = target.source === 'exercise' || target.facts ? copy.sentExercise : copy.sentScreen;
  const max = PROBLEM_REPORT_LIMITS.note;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: c.scrim }]} onLayout={onLayout}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel={copy.close} onPress={onClose} />
        <View
          testID="report-sheet"
          accessibilityViewIsModal
          style={[
            styles.sheet,
            // Dark: a hairline instead of the shadow, like the cards and the feedback sheet.
            colorScheme === 'dark' ? { borderTopWidth: 1, borderTopColor: c.border } : surfaceShadow(elevation.shadowLg, colorScheme),
            { backgroundColor: c.surfaceRaised, paddingBottom: space.s5 + (lift > 0 ? lift : insets.bottom) },
          ]}
        >
          <SheetGrabber />
          <AppText variant="heH2" accessibilityRole="header">
            {copy.title}
          </AppText>
          <ScrollView
            ref={scroll}
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {tip || question !== '' ? (
              <View testID="report-tip" style={[styles.tip, { borderColor: c.border }]}>
                <Pressable
                  testID="report-tip-toggle"
                  accessibilityRole="button"
                  accessibilityState={{ expanded: tipOpen }}
                  onPress={() => setTipOpen((o) => !o)}
                  style={styles.tipHead}
                >
                  <AppText variant="heSmall" color="primary" style={{ flex: 1, textAlign: 'auto' }}>
                    {tip ? (tipOpen ? copy.tipHide : copy.tipShow) : tipOpen ? copy.questionHide : copy.questionShow}
                  </AppText>
                </Pressable>
                {tipOpen ? (
                  <View testID="report-tip-text" style={{ gap: space.s2 }}>
                    {tip ? (
                      <>
                        <AppText variant="heBodyStrong" selectable style={{ textAlign: 'auto' }}>
                          {plainHe(tip.titleHe)}
                        </AppText>
                        <AppText variant="heSmall" selectable style={{ textAlign: 'auto' }}>
                          {plainHe(tip.bodyHe)}
                        </AppText>
                      </>
                    ) : (
                      <AppText variant="heSmall" selectable style={{ textAlign: 'auto' }}>
                        {question}
                      </AppText>
                    )}
                    <PillButton
                      testID="report-copy-to-note"
                      label={copy.copyToNote}
                      onPress={() => setNote((n) => appendToNote(n, question))}
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
            <View accessibilityRole="radiogroup" style={{ gap: space.s2 }}>
              {reasons.map((r) => {
                const selected = reason === r;
                return (
                  <Pressable
                    key={r}
                    testID={`report-reason-${r}`}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setReason(r)}
                    style={[styles.reason, { borderColor: selected ? c.primary : c.border, backgroundColor: selected ? c.primarySoft : c.surface }]}
                  >
                    <View style={[styles.radio, { borderColor: selected ? c.primary : c.textTertiary }]}>
                      {selected ? <View style={[styles.radioDot, { backgroundColor: c.primary }]} /> : null}
                    </View>
                    <AppText variant="heBody" style={{ flex: 1, textAlign: 'auto' }}>
                      {copy.reasons[r] ?? r}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ gap: space.s2 }}>
              <AppText variant="heSmall" color="textSecondary">
                {copy.noteLabel}
              </AppText>
              <TextInput
                testID="report-note"
                value={note}
                onChangeText={setNote}
                onFocus={() => {
                  noteKeyboard.onFocus();
                  setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 150);
                }}
                onBlur={noteKeyboard.onBlur}
                multiline
                maxLength={max}
                placeholder={copy.notePlaceholder}
                placeholderTextColor={c.textTertiary}
                accessibilityLabel={copy.noteLabel}
                style={[
                  styles.note,
                  {
                    borderColor: c.border,
                    backgroundColor: c.surface,
                    color: c.text,
                    fontFamily: theme.type.heBody.fontFamily,
                    fontSize: theme.type.heBody.fontSize,
                  },
                ]}
              />
              <AppText variant="heCaption" color="textSecondary" testID="report-note-counter">
                {copy.noteCounter(note.length, max)}
              </AppText>
            </View>
            <AppText variant="heCaption" color="textSecondary" testID="report-sent-line">
              {sentLine}
            </AppText>
          </ScrollView>
          <Button title={copy.send} fullWidth disabled={reason === null} testID="report-send" onPress={() => reason !== null && onSend(reason, note)} />
          <Button title={copy.cancel} variant="ghost" fullWidth testID="report-cancel" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: space.gutter,
    paddingTop: space.s5,
    gap: space.s3,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  // Shrinks when the sheet is taller than the screen (a small phone, the keyboard); the buttons below stay in view.
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { gap: space.s4, paddingBottom: space.s3 },
  tip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: space.s4, paddingVertical: space.s3, gap: space.s2 },
  tipHead: { minHeight: 32, flexDirection: rowFromRight, alignItems: 'center' },
  reason: {
    minHeight: 48,
    flexDirection: rowFromRight,
    alignItems: 'center',
    gap: space.s4,
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  note: {
    minHeight: 88,
    maxHeight: 140,
    borderWidth: 2,
    borderRadius: 16,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
    textAlign: 'auto',
    textAlignVertical: 'top',
    writingDirection: 'auto',
  },
});
