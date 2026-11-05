import type { Lesson } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { readingLessons, soundLessons, useAppStore } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/** ~20 seconds per exercise, 1.2 exercises per item, rounded up. */
const minutesFor = (items: number) => Math.max(1, Math.round((Math.min(items, PRACTICE_MAX_ITEMS) * 1.2 * 20) / 60));

/**
 * What the Practice tab held, on Today since the 2026-11 redesign (docs/plans/2026-11-redesign.md §4; docs/screens/practice.md):
 * `ReviewCard` is the "smart review", `MoreToPractice` the reading and sound lessons. The learned words are the Words tab.
 *  - items learned and due: review of the <= 15 most overdue;
 *  - items learned, none due: "extra practice" on the weakest learned items (v1 choice, see pickExtraPracticeItems);
 *  - nothing learned yet: disabled button + explanation.
 */
export function ReviewCard() {
  const { theme } = useTheme();
  const router = useRouter();
  const dueCount = useAppStore((s) => s.dueCount);
  const learned = useAppStore((s) => s.learnedCount);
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

  const filled = !none && !allDone;
  const fg = filled ? 'onPrimaryFill' : 'text';
  const muted = filled ? 'onPrimaryFillMuted' : 'textSecondary';

  return (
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
  );
}

/**
 * Reading and sounds (ADR 0025 §3, docs/07 U00): Section 0's lessons, off the guided path, open at any time.
 * The reading units are here for everyone, also when they are not on the path.
 */
export function MoreToPractice() {
  const router = useRouter();
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const sounds = useMemo(soundLessons, []);
  const reading = useMemo(readingLessons, []);
  return (
    <>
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
    </>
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
