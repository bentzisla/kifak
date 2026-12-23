import type { Lesson } from '@app/content-schema';
import { PRACTICE_LONG_ITEMS, isDue, practiceSessionSize, resolveGender, retrievability } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { lexicon, readingLessons, reviewStatesOf, soundLessons, useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Button, Icon, fonts, mk, useTheme } from '@/ui';
import { textAlignStart } from '@/features/lesson/components/layout';

/** ~20 seconds per exercise, 1.2 exercises per item, rounded up. */
export const minutesFor = (items: number) => Math.max(1, Math.round((Math.min(items, PRACTICE_LONG_ITEMS) * 1.2 * 20) / 60));

/**
 * What the Practice tab held, on Today since the 2026-11 redesign (docs/plans/2026-11-redesign.md §4; docs/screens/practice.md):
 * `ReviewCard` is the "smart review", `MoreToPractice` the reading and sound lessons. The learned words are the Words tab.
 *  - items learned and due: review of the <= 15 most overdue;
 *  - items learned, none due: "extra practice" on the weakest learned items (v1 choice, see pickExtraPracticeItems);
 *  - nothing learned yet: disabled button + explanation.
 */
export function ReviewCard() {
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
  const session = Math.min(dueCount, practiceSessionSize(dueCount));
  const countText = dueCount === 1 ? 'מילה אחת מתחילה להישכח' : `${dueCount} מילים מתחילות להישכח`;
  const title = none ? 'חזרה' : allDone ? 'אין מילים לחזרה היום' : `חזרה של ${minutesFor(session)} דקות`;

  return (
    <View testID="practice-hero" style={{ gap: mk(6) }}>
      {/* The mockup's `.rev`: the title in bold 13, the count beside it in grey 11.5. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: mk(8), flexWrap: 'wrap', paddingHorizontal: mk(4) }}>
        <AppText variant="heBody" testID={allDone ? 'practice-done' : undefined} style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(19) }}>
          {title}
        </AppText>
        {!none && !allDone ? (
          <AppText variant="heSmall" color="textSecondary" testID="practice-count" style={{ fontSize: mkFont(11.5), lineHeight: mkLine(17) }}>
            {countText}
          </AppText>
        ) : null}
      </View>
      {none ? (
        <AppText variant="heBody" color="textSecondary" testID="practice-empty">
          עוד אין מה לתרגל. אחרי השיעור הראשון נתחיל לחזור על מה שלמדת.
        </AppText>
      ) : allDone ? (
        <AppText variant="heSmall" color="textSecondary">
          אפשר לתרגל את המילים הקשות לך.
        </AppText>
      ) : (
        <FadingWords />
      )}
      {empty && (
        <AppText variant="heBody" color="error">
          לא הצלחנו להכין חזרה כרגע.
        </AppText>
      )}
      {!none ? (
        <Button
          testID="start-review"
          title={allDone ? 'תרגול נוסף' : dueCount > session ? `חזרה על ${session} מתוך ${dueCount}` : 'התחלת החזרה'}
          size="sm"
          variant={allDone ? 'secondary' : 'ink'}
          fullWidth
          disabled={busy}
          onPress={start}
        />
      ) : null}
    </View>
  );
}

/**
 * The due words themselves, the three closest to being forgotten, each with a small strength meter like signal bars
 * (docs/plans/2026-11-redesign.md, screen 1), instead of a bare count.
 */
function FadingWords() {
  const { theme } = useTheme();
  const c = theme.colors;
  const cards = useAppStore((s) => s.cards);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const words = useMemo(() => {
    const now = new Date();
    return reviewStatesOf(cards)
      .filter((st) => isDue(st.card, now) && lexicon[st.itemId])
      .map((st) => ({ id: st.itemId, r: retrievability(st.card, now) }))
      .sort((a, b) => a.r - b.r)
      .slice(0, 3);
  }, [cards]);
  if (words.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', gap: mk(6) }} testID="practice-words">
      {words.map((w) => {
        const bars = Math.max(1, Math.min(4, Math.ceil(w.r * 4)));
        return (
          <View key={w.id} style={{ flex: 1, borderRadius: mkRadius(14), borderWidth: 1, borderColor: c.border, paddingHorizontal: mk(8), paddingVertical: mk(6), alignItems: 'center' }}>
            <Text numberOfLines={1} adjustsFontSizeToFit accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(15.5), lineHeight: mkLine(25.5), color: c.text, writingDirection: 'rtl' }}>
              {resolveGender(lexicon[w.id]!.text, gender).ar}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: mk(2), height: mk(10) }} accessibilityLabel={`חוזק ${bars} מתוך 4`}>
              {[1, 2, 3, 4].map((i) => (
                <View key={i} style={{ width: mk(3), height: mk(2 + i * 2), borderRadius: 1, backgroundColor: i <= bars ? c.text : c.border }} />
              ))}
            </View>
          </View>
        );
      })}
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

/**
 * A titled list of Section 0 lessons (reading, sounds). Folded to one quiet row ("קריאה · 3 מתוך 8 ‹"), as the mockup's
 * Today has no long lists; a tap opens the rows (one per lesson, a check once it was played).
 */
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
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  if (props.lessons.length === 0) return null;
  const doneCount = props.lessons.filter((l) => props.done(l.id)).length;
  return (
    <View style={{ borderRadius: mkRadius(18), borderWidth: 1, borderColor: c.border, overflow: 'hidden' }}>
      <Pressable
        testID={`${props.idPrefix}-toggle`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityHint={props.note}
        onPress={() => setOpen((v) => !v)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: mk(10), paddingVertical: mk(10), paddingHorizontal: mk(14), opacity: pressed ? 0.75 : 1 })}
      >
        <Icon name={props.icon} size={mk(18)} color="textSecondary" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13.5), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart }}>{props.title}</Text>
          {open ? <Text style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(11.5), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>{props.note}</Text> : null}
        </View>
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.textSecondary }}>{open ? 'סגירה' : `${doneCount} מתוך ${props.lessons.length} ‹`}</Text>
      </Pressable>
      {open
        ? props.lessons.map((l, i) => {
            const done = props.done(l.id);
            const title = l.titleHe ?? `שיעור ${i + 1}`;
            return (
              <Pressable
                key={l.id}
                testID={`${props.idPrefix}-${l.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${props.title}, ${title}${done ? ', עשית' : ''}`}
                onPress={() => props.onOpen(l.id)}
                style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, paddingHorizontal: mk(14), paddingVertical: theme.space.s2, borderTopWidth: 1, borderTopColor: c.border }}
              >
                <Icon name={done ? 'checkCircle' : props.icon} size={20} color={done ? 'success' : 'textTertiary'} />
                <AppText variant="heBody" style={{ flex: 1 }}>
                  {title}
                </AppText>
                <Icon name="chevron" size={18} color="textTertiary" />
              </Pressable>
            );
          })
        : null}
    </View>
  );
}
