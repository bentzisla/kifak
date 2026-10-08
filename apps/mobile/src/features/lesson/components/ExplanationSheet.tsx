import type { Gender } from '@app/content-schema';
import { useEffect, useMemo } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';

import { Button, elevation, space, useTheme } from '@/ui';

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
 */
export function ExplanationSheet({ explanation, gender, showTranslit, lessonId, onClose }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;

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
  const noGloss = useMemo<GlossApi>(() => ({ lookup: () => undefined, activeToken: null, toggle: noop }), []);

  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: c.scrim }]}>
        <Pressable style={styles.flex} accessibilityLabel="סגירה" onPress={onClose} />
        <Animated.View
          entering={SlideInDown.duration(240)}
          testID="explanation-sheet"
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: c.surface }]}
        >
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false}>
            <GlossProvider api={noGloss}>
              <ExerciseView
                exercise={explanation.exercise}
                gender={gender}
                showTranslit={showTranslit}
                disabled
                onAnswerChange={noop}
                onSubmit={noop}
                lessonId={lessonId}
              />
            </GlossProvider>
          </ScrollView>
          <Button title="הבנתי, ממשיכים" fullWidth testID="explanation-close" onPress={onClose} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1 },
  sheet: {
    maxHeight: '85%',
    paddingHorizontal: space.gutter,
    paddingTop: space.s5,
    paddingBottom: space.s5,
    gap: space.s4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowColor: elevation.shadowLg.ios.shadowColor,
    shadowOpacity: elevation.shadowLg.ios.shadowOpacity,
    shadowOffset: elevation.shadowLg.ios.shadowOffset,
    shadowRadius: elevation.shadowLg.ios.shadowRadius,
    elevation: elevation.shadowLg.android,
  },
  body: { flexGrow: 0 },
  bodyContent: { paddingBottom: space.s3 },
});
