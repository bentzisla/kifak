import { lessonNameHe, unitIdOfLessonId } from '@app/core';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { catchUpHiddenOn, getLesson, getUnit, hideCatchUpToday, openCatchUpLessons, useAppStore } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/** "נוספו 3 שיעורי השלמה": the count in words for one and two, digits from three. */
export function catchUpHeadline(n: number): string {
  if (n === 1) return 'נוסף שיעור השלמה ליחידה שכבר עברת';
  if (n === 2) return 'נוספו שני שיעורי השלמה ליחידות שכבר עברת';
  return `נוספו ${n} שיעורי השלמה ליחידות שכבר עברת`;
}

/** The line under the headline: which lesson the button opens ("הבא: יחידה 7 · ההוא, ההיא ואלה"). */
export function catchUpNextLine(lessonId: string): string {
  const unitId = unitIdOfLessonId(lessonId) ?? '';
  const n = Number(unitId.slice(1));
  const lesson = getLesson(lessonId);
  const name = lesson?.titleHe?.trim() || lessonNameHe(lessonId, lesson?.type);
  return Number.isFinite(n) && n > 0 ? `הבא: יחידה ${n} · ${name}` : `הבא: ${name}`;
}

/**
 * The line under the headline: words when one of the open lessons teaches words (ADR 0023's missing words), else what
 * the story and grammar lessons added behind the learner are.
 */
export function catchUpBlurb(ids: readonly string[]): string {
  if (ids.some((id) => (getLesson(id)?.newItems.length ?? 0) > 0)) {
    return 'מילים בסיסיות שהוספנו לקורס, כדי שבכל רמה יהיו לך כל המילים שלה. כל שיעור כ-5 דקות.';
  }
  return ids.length === 1
    ? 'סיפור או שיעור דקדוק קצר שהוספנו, בלי מילים חדשות. כ-5 דקות.'
    : 'סיפורים ושיעורי דקדוק קצרים שהוספנו, בלי מילים חדשות. כל שיעור כ-5 דקות.';
}

/**
 * The catch-up card above Continue (ADR 0023 §3): every lesson a content update added behind the learner
 * that they never played (`openCatchUpLessons`: words, stories and grammar alike; Ben, 2026-11-12), played in path order, one lesson per tap. Never blocks Continue; "לא היום" hides it until
 * tomorrow. The end of a catch-up lesson offers the next one (LessonCompleteScreen).
 */
export function CatchUpCard({ onOpen }: { onOpen: (lessonId: string, index: number) => void }) {
  const { theme } = useTheme();
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const [hidden, setHidden] = useState<boolean | undefined>(undefined);

  const ids = openCatchUpLessons(steps, path);
  useEffect(() => {
    let live = true;
    void catchUpHiddenOn(new Date()).then((h) => live && setHidden(h), () => live && setHidden(false));
    return () => {
      live = false;
    };
  }, []);

  if (ids.length === 0 || hidden !== false) return null;
  const next = ids[0]!;
  const index = steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === next);
  const unitTitle = getUnit(unitIdOfLessonId(next) ?? '')?.titleHe;

  const hide = () => {
    setHidden(true);
    void hideCatchUpToday(new Date());
  };

  return (
    <Card variant="soft" testID="catch-up-card" style={{ gap: theme.space.s4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.s3 }}>
        <Icon name="sparkles" size={22} color="primary" />
        <View style={{ flex: 1, gap: theme.space.s1 }}>
          <AppText variant="heBodyStrong">{catchUpHeadline(ids.length)}</AppText>
          <AppText variant="heSmall" color="textSecondary">
            {catchUpBlurb(ids)}
          </AppText>
          <AppText variant="heSmall" color="text" testID="catch-up-next">
            {catchUpNextLine(next)}
            {unitTitle ? ` (${unitTitle})` : ''}
          </AppText>
        </View>
      </View>
      <View style={{ gap: theme.space.s2 }}>
        <Button testID="catch-up-go" title={ids.length === 1 ? 'לשיעור ההשלמה' : 'לשיעור ההשלמה הבא'} fullWidth onPress={() => onOpen(next, index)} />
        <Button testID="catch-up-later" title="לא היום" variant="ghost" size="sm" fullWidth onPress={hide} />
      </View>
    </Card>
  );
}
