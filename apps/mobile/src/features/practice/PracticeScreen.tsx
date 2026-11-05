import { lessonOrder, type Lesson } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS, completedPathLessonIds } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { course, lexicon, readingLessons, soundLessons, useAppStore } from '@/data';
import { learnedWordCount } from '@/features/words/learned';
import { AppText, Button, Card, Icon, Screen, useTheme } from '@/ui';

/** ~20 seconds per exercise, 1.2 exercises per item, rounded up. */
const minutesFor = (items: number) => Math.max(1, Math.round((Math.min(items, PRACTICE_MAX_ITEMS) * 1.2 * 20) / 60));

/**
 * Practice tab (docs/screens/practice.md): "smart review", the learned words, and the sound lessons.
 *  - items learned and due: review of the <= 15 most overdue;
 *  - items learned, none due: "extra practice" on the weakest learned items (v1 choice, see pickExtraPracticeItems);
 *  - nothing learned yet: disabled button + explanation.
 *  - "צלילים": Section 0's minimal-pair lessons (docs/07 U00, full scan #22), off the guided path, open at any time.
 */
export default function PracticeScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const dueCount = useAppStore((s) => s.dueCount);
  const learned = useAppStore((s) => s.learnedCount);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const wordCount = useMemo(
    () =>
      learnedWordCount({
        lexicon,
        lessonOrder: lessonOrder(course),
        completedLessonIds: completedPathLessonIds(steps, path, Object.keys(lessonProgress)),
        gender,
      }),
    [gender, steps, path, lessonProgress],
  );
  const noWords = wordCount === 0;
  const sounds = useMemo(soundLessons, []);
  const reading = useMemo(readingLessons, []);
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);

  // Cache refresh every time the tab gains focus (cards fall due while the app stays open); the store also
  // refreshes after every lesson / review.
  useFocusEffect(
    useCallback(() => {
      void useAppStore.getState().refreshDue();
    }, []),
  );

  const start = useCallback(async () => {
    setBusy(true);
    setEmpty(false);
    try {
      const lesson = await useAppStore.getState().startReview(new Date());
      if (lesson) router.push('/review');
      else setEmpty(true);
    } finally {
      setBusy(false);
    }
  }, [router]);

  const none = learned === 0;
  const allDone = !none && dueCount === 0;
  const session = Math.min(dueCount, PRACTICE_MAX_ITEMS);
  const countText =
    dueCount === 1 ? 'מילה אחת מחכה לחזרה' : `${dueCount} מילים מחכות לחזרה`;

  // The hero carries the count and the start button (docs/plans/2026-10-ui-redesign.md §6, R8): on the deep sea fill while
  // something waits, a quiet card when everything is done or nothing is learned yet. The decorative star is gone.
  const filled = !none && !allDone;
  const fg = filled ? 'onPrimaryFill' : 'text';
  const muted = filled ? 'onPrimaryFillMuted' : 'textSecondary';

  return (
    <Screen>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: theme.space.s6, paddingBottom: theme.space.s6, gap: theme.space.s5 }}
        showsVerticalScrollIndicator={false}
      >
        <AppText variant="heH1">תרגול</AppText>

        <View
          testID="practice-hero"
          style={{
            backgroundColor: filled ? theme.colors.primaryFill : theme.colors.surface,
            borderWidth: filled ? 0 : 1,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.xl,
            padding: theme.space.s6,
            gap: theme.space.s4,
          }}
        >
          <AppText variant="heSmall" color={muted}>
            חזרה
          </AppText>
          {none ? (
            <AppText variant="heBody" color="textSecondary" testID="practice-empty">
              עוד אין מה לתרגל. אחרי השיעור הראשון נתחיל לחזור על מה שלמדת.
            </AppText>
          ) : allDone ? (
            <View style={{ gap: theme.space.s2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
                <Icon name="checkCircle" size={28} color="success" />
                <AppText variant="heH2" testID="practice-done" style={{ flex: 1 }}>
                  אין מילים לחזרה היום.
                </AppText>
              </View>
              <AppText variant="heBody" color="textSecondary">
                אפשר לתרגל את המילים הקשות לך.
              </AppText>
            </View>
          ) : (
            <View style={{ gap: theme.space.s1 }}>
              <AppText variant="heDisplay" color={fg} style={{ fontVariant: ['tabular-nums'] }} accessibilityElementsHidden importantForAccessibility="no">
                {`⁦${dueCount}⁩`}
              </AppText>
              <AppText variant="heBodyStrong" color={fg} testID="practice-count">
                {countText}
              </AppText>
              <AppText variant="heSmall" color={muted}>
                {dueCount > PRACTICE_MAX_ITEMS
                  ? `${session} מתוך ${dueCount}, כ-${minutesFor(session)} דקות`
                  : `כ-${minutesFor(session)} דקות`}
              </AppText>
            </View>
          )}
          {empty && (
            <AppText variant="heBody" color={filled ? 'onPrimaryFill' : 'error'}>
              לא הצלחנו להכין חזרה כרגע.
            </AppText>
          )}
          {none ? (
            <Button title="לשיעור הראשון" fullWidth onPress={() => router.replace('/learn')} />
          ) : null}
          <Button
            testID="start-review"
            title={allDone ? 'תרגול נוסף' : 'התחלת החזרה'}
            size="lg"
            variant={filled ? 'secondary' : 'primary'}
            fullWidth
            disabled={none || busy}
            onPress={start}
          />
        </View>

        <Card variant="flat" style={{ paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' }}>
          <Pressable
            testID="open-words"
            accessibilityRole="button"
            accessibilityState={{ disabled: noWords }}
            accessibilityLabel={noWords ? 'המילים שלמדת. המילים יופיעו כאן אחרי השיעור הראשון' : `המילים שלמדת, ${wordCount} מילים וביטויים`}
            disabled={noWords}
            onPress={() => router.push('/words')}
            style={{ minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, paddingHorizontal: theme.space.s5, paddingVertical: theme.space.s4 }}
          >
            <Icon name="book" size={24} color={noWords ? 'disabledText' : 'primary'} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heBodyStrong" color={noWords ? 'disabledText' : 'text'}>
                המילים שלמדת
              </AppText>
              <AppText variant="heSmall" color={noWords ? 'disabledText' : 'textSecondary'} testID="open-words-note">
                {noWords ? 'המילים יופיעו כאן אחרי השיעור הראשון' : `${wordCount} מילים וביטויים`}
              </AppText>
            </View>
            {noWords ? null : <Icon name="chevron" size={18} color="textTertiary" />}
          </Pressable>
        </Card>

        {/* ADR 0025 §3: the reading units are here for everyone, also when they are not on the path. */}
        <LessonListCard
          title="קריאה"
          note="ללמוד לקרוא את האותיות הערביות, או לחדד אותן"
          lessons={reading}
          idPrefix="open-reading"
          icon="book"
          done={(id) => lessonProgress[id] !== undefined}
          onOpen={(id) => router.push(`/lesson/${id}`)}
        />
        <LessonListCard
          title="צלילים"
          note="לשמוע את מה שאין בעברית: זוגות מילים שנבדלות בצליל אחד"
          lessons={sounds}
          idPrefix="open-sounds"
          icon="speaker"
          done={(id) => lessonProgress[id] !== undefined}
          onOpen={(id) => router.push(`/lesson/${id}`)}
        />
      </ScrollView>
    </Screen>
  );
}

/** A titled list of Section 0 lessons (reading, sounds): one row per lesson, a check once it was played. */
function LessonListCard(props: {
  title: string;
  note: string;
  lessons: readonly Lesson[];
  idPrefix: string;
  icon: 'book' | 'speaker';
  done: (lessonId: string) => boolean;
  onOpen: (lessonId: string) => void;
}) {
  const { theme } = useTheme();
  if (props.lessons.length === 0) return null;
  return (
    <Card variant="flat" style={{ paddingHorizontal: 0, paddingVertical: 0, overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: theme.space.s5, paddingTop: theme.space.s4, gap: 2 }}>
        <AppText variant="heBodyStrong">{props.title}</AppText>
        <AppText variant="heSmall" color="textSecondary">
          {props.note}
        </AppText>
      </View>
      {props.lessons.map((l, i) => {
        const done = props.done(l.id);
        const title = l.titleHe ?? `שיעור ${i + 1}`;
        return (
          <Pressable
            key={l.id}
            testID={`${props.idPrefix}-${l.id}`}
            accessibilityRole="button"
            accessibilityLabel={`${props.title}, ${title}${done ? ', עשית' : ''}`}
            onPress={() => props.onOpen(l.id)}
            style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, paddingHorizontal: theme.space.s5, paddingVertical: theme.space.s3 }}
          >
            <Icon name={done ? 'checkCircle' : props.icon} size={22} color={done ? 'success' : 'primary'} />
            <AppText variant="heBody" style={{ flex: 1 }}>
              {title}
            </AppText>
            <Icon name="chevron" size={18} color="textTertiary" />
          </Pressable>
        );
      })}
    </Card>
  );
}
