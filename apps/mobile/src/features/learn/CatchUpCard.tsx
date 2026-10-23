import { catchUpLessons } from '@app/core';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { catchUpHiddenOn, hideCatchUpToday, useAppStore } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/** "נוספו 3 שיעורי השלמה": the count in words for one and two, digits from three. */
export function catchUpHeadline(n: number): string {
  if (n === 1) return 'נוסף שיעור השלמה ליחידה שכבר עברת';
  if (n === 2) return 'נוספו שני שיעורי השלמה ליחידות שכבר עברת';
  return `נוספו ${n} שיעורי השלמה ליחידות שכבר עברת`;
}

/**
 * The catch-up card above Continue (ADR 0023 §3): lessons a content update added behind the learner (`path.newBefore`),
 * played oldest first, one lesson per tap. Never blocks Continue; "לא היום" hides it until tomorrow.
 */
export function CatchUpCard({ onOpen }: { onOpen: (lessonId: string, index: number) => void }) {
  const { theme } = useTheme();
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const [hidden, setHidden] = useState<boolean | undefined>(undefined);

  const ids = catchUpLessons(steps, path.newBefore);
  useEffect(() => {
    let live = true;
    void catchUpHiddenOn(new Date()).then((h) => live && setHidden(h), () => live && setHidden(false));
    return () => {
      live = false;
    };
  }, []);

  if (ids.length === 0 || hidden !== false) return null;
  const first = ids[0]!;
  const index = steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === first);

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
            שיעורים שנוספו לקורס אחרי שעברת את היחידות האלה, כדי שבכל רמה יהיו לך כל המילים שלה. כל שיעור כ-5 דקות.
          </AppText>
        </View>
      </View>
      <View style={{ gap: theme.space.s2 }}>
        <Button testID="catch-up-go" title={ids.length === 1 ? 'לשיעור ההשלמה' : 'לשיעור ההשלמה הראשון'} fullWidth onPress={() => onOpen(first, index)} />
        <Button testID="catch-up-later" title="לא היום" variant="ghost" size="sm" fullWidth onPress={hide} />
      </View>
    </Card>
  );
}
