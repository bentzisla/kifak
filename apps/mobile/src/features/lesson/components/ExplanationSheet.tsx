import type { Gender } from '@app/content-schema';
import { useEffect, useMemo } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, SheetGrabber, SheetRise, elevation, space, surfaceShadow, useTheme } from '@/ui';

import { ExerciseView } from '../exercises';
import type { LastExplanation } from '../explanation';
import { GlossProvider, type GlossApi } from './WordGloss';

interface Props {
  explanation: LastExplanation;
  gender: Gender;
  showTranslit: boolean;
  lessonId: string;
  onClose: () => void;
}

const noop = () => {};

/**
 * The last explanation card, re-rendered read-only in a bottom sheet over the running lesson. Opening and closing
 * it changes nothing in the session. Mount it only while it is open.
 *
 * Built like the sheets in `friends/parts` that work on Android: the Modal animates itself (no Reanimated `entering` on a
 * view holding touchables: on Android it can leave the touch target at its pre-animation position), the scrim is an
 * absolute sibling, and the confirm button is pinned below the scroll area and above the bottom inset. With edge-to-edge
 * the Modal draws under the system navigation bar, which would swallow taps on a button that sits at the very bottom.
 */
export function ExplanationSheet({ explanation, gender, showTranslit, lessonId, onClose }: Props) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();

  // Android back closes the sheet, not the lesson. Registered after the player's own listener, so it runs first.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);

  // The card is read-only here: no word glosses (the player's gloss belongs to the exercise underneath).
  const noGloss = useMemo<GlossApi>(() => ({ lookup: () => [], activeId: null, toggle: noop, readOnly: true }), []);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: c.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="סגירה" onPress={onClose} />
        <SheetRise
          testID="explanation-sheet"
          accessibilityViewIsModal
          style={[
            styles.sheet,
            // Dark: a hairline instead of the shadow, like the cards and the feedback sheet.
            colorScheme === 'dark' ? { borderTopWidth: 1, borderTopColor: c.border } : surfaceShadow(elevation.shadowLg, colorScheme),
            { backgroundColor: c.surfaceRaised, paddingBottom: space.s5 + insets.bottom },
          ]}
        >
          <SheetGrabber />
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            <GlossProvider api={noGloss}>
              <ExerciseView
                exercise={explanation.exercise}
                gender={gender}
                showTranslit={showTranslit}
                disabled
                onAnswerChange={noop}
                onSubmit={noop}
                lessonId={explanation.lessonId ?? lessonId}
              />
            </GlossProvider>
          </ScrollView>
          <Button title="המשך" fullWidth testID="explanation-close" onPress={onClose} />
        </SheetRise>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '85%',
    paddingHorizontal: space.gutter,
    paddingTop: space.s5,
    gap: space.s4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  // Shrinks when the card is taller than the sheet; the button below stays in view.
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingBottom: space.s3 },
});
