import { lessonOrder } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { course, lexicon, useAppStore } from '@/data';
import { learnedWordCount } from '@/features/words/learned';
import { AppText, Button, Card, Icon, Screen, Star8, useTheme } from '@/ui';

/** ~20 seconds per exercise, 1.2 exercises per item, rounded up. */
const minutesFor = (items: number) => Math.max(1, Math.round((Math.min(items, PRACTICE_MAX_ITEMS) * 1.2 * 20) / 60));

/**
 * Practice tab (docs/screens/practice.md, v1): only "smart review".
 *  - items learned and due: review of the <= 15 most overdue;
 *  - items learned, none due: "extra practice" on the weakest learned items (v1 choice, see pickExtraPracticeItems);
 *  - nothing learned yet: disabled button + explanation.
 */
export default function PracticeScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const dueCount = useAppStore((s) => s.dueCount);
  const learned = useAppStore((s) => s.learnedCount);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const wordCount = useMemo(
    () => learnedWordCount({ lexicon, lessonOrder: lessonOrder(course), nextIndex, gender }),
    [gender, nextIndex],
  );
  const noWords = wordCount === 0;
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
    dueCount === 1 ? 'פריט אחד מחכה לחזרה' : `${dueCount} פריטים מחכים לחזרה`;

  return (
    <Screen>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1, paddingTop: theme.space.s6, gap: theme.space.s5 }}
        showsVerticalScrollIndicator={false}
      >
        <AppText variant="heH1">תרגול</AppText>

        <Card variant="flat" style={{ gap: theme.space.s3 }} testID="practice-hero">
          <AppText variant="heH2">חזרה חכמה</AppText>
          {none ? (
            <AppText variant="heBody" color="textSecondary" testID="practice-empty">
              עוד אין מה לתרגל. סיימו שיעור ראשון ונתחיל לחזור על מה שלמדתם.
            </AppText>
          ) : allDone ? (
            <>
              <AppText variant="heBodyStrong" testID="practice-done">
                הכול מעודכן! חזרו מחר לחזרה הבאה.
              </AppText>
              <AppText variant="heBody" color="textSecondary">
                רוצים עוד תרגול? נחזור על המילים שהכי קשה לכם לזכור.
              </AppText>
            </>
          ) : (
            <>
              <AppText variant="heBodyStrong" testID="practice-count">
                {countText}
              </AppText>
              <AppText variant="heBody" color="textSecondary">
                {dueCount > PRACTICE_MAX_ITEMS
                  ? `נתרגל ${session} מתוך ${dueCount} · כ-${minutesFor(session)} דקות`
                  : `כ-${minutesFor(session)} דקות`}
              </AppText>
            </>
          )}
          {empty && (
            <AppText variant="heBody" color="danger">
              לא הצלחנו להכין חזרה כרגע.
            </AppText>
          )}
        </Card>

        <Pressable
          testID="open-words"
          accessibilityRole="button"
          accessibilityState={{ disabled: noWords }}
          accessibilityLabel={noWords ? 'המילים שלמדת. המילים יופיעו כאן אחרי השיעור הראשון' : `המילים שלמדת, ${wordCount} מילים וביטויים`}
          disabled={noWords}
          onPress={() => router.push('/words')}
        >
          <Card variant="raised" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
            <Icon name="book" size={28} color={noWords ? 'disabledText' : 'primary'} />
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heH3" color={noWords ? 'disabledText' : 'text'}>
                המילים שלמדת
              </AppText>
              <AppText variant="heSmall" color={noWords ? 'disabledText' : 'textSecondary'} testID="open-words-note">
                {noWords ? 'המילים יופיעו כאן אחרי השיעור הראשון' : `${wordCount} מילים וביטויים · חיפוש, האזנה ותרגול עצמי`}
              </AppText>
            </View>
            {noWords ? null : <Icon name="chevron" size={20} color="textTertiary" />}
          </Card>
        </Pressable>

        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 160 }}>
          <Star8 size={140}>
            {allDone ? (
              <Icon name="check" size={56} color="onPrimarySoft" strokeWidth={3} />
            ) : (
              <AppText variant="heDisplay" color="onPrimarySoft">{none ? '؟' : String(dueCount)}</AppText>
            )}
          </Star8>
        </View>
      </ScrollView>

      <View style={{ paddingVertical: theme.space.s4, gap: theme.space.s3 }}>
        {none && (
          <Button title="לשיעור הראשון" variant="secondary" fullWidth onPress={() => router.replace('/learn')} />
        )}
        <Button
          testID="start-review"
          title={allDone ? 'תרגול נוסף' : 'להתחיל חזרה'}
          size="lg"
          fullWidth
          disabled={none || busy}
          onPress={start}
        />
      </View>
    </Screen>
  );
}
