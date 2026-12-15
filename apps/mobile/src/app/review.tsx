import type { Lesson } from '@app/content-schema';
import { resolveGender, testedItems, type SessionSummary } from '@app/core';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';

import { lexicon, reviewResultOf, useAppStore } from '@/data';
import { SessionIntro } from '@/features/lesson/components/SessionIntro';
import { LessonPlayer } from '@/features/lesson/LessonPlayer';
import { recordAndHandOff } from '@/features/lesson/result';
import { mkFont, mkLine, mkRadius,  AppText, Button, Screen, mk, useTheme } from '@/ui';

/**
 * `/review`: plays the synthetic review lesson built by `startReview` (Practice tab or Learn "Continue").
 * The lesson is built by the caller of this route; here it is read from the store (built on demand if absent).
 */
export default function ReviewRoute() {
  const lesson = useAppStore((s) => s.reviewLesson);
  const origin = useAppStore((s) => s.reviewOrigin);
  const [started, setStarted] = useState(false);

  const onFinish = useCallback(async (summary: SessionSummary) => {
    const result = reviewResultOf(summary);
    const now = new Date();
    if (lesson) {
      // A failed save is said on Lesson Complete, with a retry (PLY-10).
      await recordAndHandOff(
        () => useAppStore.getState().recordReviewResult({ lessonId: lesson.id, result, now }),
        (outcome) => ({ lessonId: lesson.id, summary: result, stepIndex: -1, outcome }),
        'review',
      );
    }
    router.replace('/lesson-complete');
  }, [lesson]);

  if (!lesson) {
    return (
      <Screen>
        {/* The message in the middle of the screen and the way back at the bottom, full width, as every screen's main
            action (it sat under the title as a small black pill at the edge). */}
        <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 24 }}>
          <AppText variant="heH2" style={{ textAlign: 'center' }}>
            אין מה לחזור עליו כרגע
          </AppText>
        </View>
        <View style={{ paddingBottom: 16 }}>
          <Button title="אחורה" fullWidth onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
        </View>
      </Screen>
    );
  }

  if (origin.kind === 'sectionRefresh' && !started) {
    return <RefreshIntro lesson={lesson} sectionId={origin.sectionId} onStart={() => setStarted(true)} />;
  }

  return <LessonPlayer key={lesson.id} lesson={lesson} stepIndex={-1} onFinish={onFinish} />;
}

/** The mockup's "רענון" intro: what the refresh is for, the words it brings back, how long it takes. */
function RefreshIntro({ lesson, sectionId, onStart }: { lesson: Lesson; sectionId: number; onStart: () => void }) {
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender) ?? 'm';
  const words = useMemo(() => {
    const ids = [...new Set(lesson.exercises.flatMap((e) => testedItems(e, lexicon)))];
    return ids.map((id) => lexicon[id]).filter((it) => it !== undefined).slice(0, 8);
  }, [lesson]);
  return (
    <SessionIntro
      title="רענון"
      heading={`רענון של חלק ${sectionId}`}
      sub={`לפני שעוברים לחלק ${sectionId + 1}, נחזק את מה שמתחיל להישכח.`}
      stats={[
        { value: String(lesson.exercises.length), label: 'תרגילים' },
        { value: `~${Math.max(1, Math.round(lesson.exercises.length / 2))}`, label: 'דקות' },
      ]}
      startLabel="להתחיל רענון"
      startTestID="refresh-start"
      onStart={onStart}
      testID="refresh-intro"
    >
      {words.length > 0 ? (
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', gap: mk(6), paddingVertical: mk(6) }}>
          {words.map((w) => (
            <View
              key={w.id}
              style={{ borderRadius: mkRadius(14), borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: theme.colors.border, paddingHorizontal: mk(12), paddingVertical: mk(2) }}
            >
              <AppText variant="arS" style={{ fontSize: mkFont(19), lineHeight: mkLine(30) }}>
                {resolveGender(w.text, gender).ar}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </SessionIntro>
  );
}
