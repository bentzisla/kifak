import { LEVELS, type Level } from '@app/core';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, useTheme } from '@/ui';

import { useLevel } from './useLevel';

/** What each level means in real, spoken life. Short, concrete, no jargon. */
const MEANING: Record<Level, string> = {
  'Pre-A1': 'מכירים את הצלילים ואת המילים הראשונות.',
  A1: 'אפשר לברך, להציג את עצמך ולבקש דברים פשוטים.',
  A2: 'אפשר לנהל שיחה קצרה על היום-יום: אוכל, דרכים, תוכניות ומה קרה אתמול.',
  B1: 'אפשר להסתדר ברוב השיחות החברתיות, לספר סיפור ולהביע דעה.',
  B2: 'שיחה שוטפת עם דוברי ערבית על מגוון נושאים, בלי להתאמץ.',
};

/** Keep Latin level names (and arrows) in their own left-to-right run inside Hebrew text. */
export const iso = (s: string) => `⁦${s}⁩`;

/** "3 חודשים", "כשנה וחצי", "כ-8 שנים". */
export function formatMonths(months: number): string {
  if (months < 1) return 'פחות מחודש';
  if (months < 12) {
    const m = Math.round(months);
    return m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  }
  const years = Math.round((months / 12) * 2) / 2;
  if (years === 1) return 'כשנה';
  if (years === 1.5) return 'כשנה וחצי';
  if (years === 2) return 'כשנתיים';
  return Number.isInteger(years) ? `כ-${years} שנים` : `כ-${Math.floor(years)} שנים וחצי`;
}

/**
 * Where the learner is on the Pre-A1 .. B2 scale, what that level means in real life, and a rough time estimate.
 * The scale runs in reading direction (starts on the right in RTL).
 */
export function LevelMap({ testID = 'level-map' }: { testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const est = useLevel();
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const doubledMinutes = Math.min(60, minutes * 2);
  const doubled = useLevel(doubledMinutes);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const p = Math.max(0, Math.min(4, est.position));
  const ratio = p / 4;
  const next = est.nextLevel;

  return (
    <Card variant="flat" style={{ gap: theme.space.s5 }} testID={testID}>
      <View style={{ gap: theme.space.s2 }}>
        <AppText variant="heCaption" color="textSecondary">
          הרמה שלך בערבית מדוברת
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space.s3 }}>
          <AppText variant="heH1" color="primary" testID="level-current">
            {iso(est.level)}
          </AppText>
          <AppText variant="heSmall" color="textSecondary">
            {est.level === 'Pre-A1' ? 'בתחילת הדרך' : 'הרמה שהגעת אליה'}
          </AppText>
        </View>
        <AppText variant="heBody">{MEANING[est.level]}</AppText>
      </View>

      {/* The scale: 5 equal columns; the track spans the centres of the first and last column. */}
      <View accessible accessibilityLabel={`הרמה הנוכחית ${est.level}`} style={{ gap: theme.space.s3 }}>
        <View style={{ paddingHorizontal: '10%' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 20 }}>
            <View
              style={{
                position: 'absolute',
                start: 0,
                end: 0,
                height: 6,
                borderRadius: 3,
                backgroundColor: c.bgSunken,
                borderWidth: 1,
                borderColor: c.border,
              }}
            />
            <View style={{ flex: ratio, height: 6, borderRadius: 3, backgroundColor: c.primary }} />
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: c.surface,
                borderWidth: 4,
                borderColor: c.primary,
                marginHorizontal: -10,
              }}
            />
            <View style={{ flex: 1 - ratio }} />
          </View>
        </View>
        <View style={{ flexDirection: 'row' }}>
          {LEVELS.map((lv, i) => {
            const reached = p >= i;
            const isCurrent = lv === est.level;
            return (
              <View key={lv} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
                {lv === 'B2' ? <Icon name="flag" size={14} color={reached ? 'primary' : 'textTertiary'} /> : null}
                <AppText
                  variant={isCurrent ? 'heSmall' : 'heCaption'}
                  color={isCurrent ? 'primary' : reached ? 'text' : 'textTertiary'}
                  style={{ textAlign: 'center' }}
                >
                  {iso(lv)}
                </AppText>
              </View>
            );
          })}
        </View>
      </View>

      <View style={{ gap: theme.space.s3, borderTopWidth: 1, borderTopColor: c.border, paddingTop: theme.space.s4 }}>
        <Pressable
          testID="level-estimate-toggle"
          accessibilityRole="button"
          accessibilityState={{ expanded: estimateOpen }}
          accessibilityLabel={estimateOpen ? 'הסתר את הערכת הזמן' : 'הצג את הערכת הזמן'}
          onPress={() => setEstimateOpen((open) => !open)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, minHeight: 48 }}
        >
          <Icon name="clock" size={18} color="primary" />
          <AppText variant="heBodyStrong" style={{ flex: 1 }}>
            {estimateOpen ? 'הסתר את הערכת הזמן' : 'הצג את הערכת הזמן'}
          </AppText>
          <View style={{ transform: [{ rotate: estimateOpen ? '180deg' : '0deg' }] }}>
            <Icon name="chevronDown" size={18} color="textSecondary" />
          </View>
        </Pressable>
        {estimateOpen ? (
          <View style={{ gap: theme.space.s3 }} testID="level-estimate">
            <AppText variant="heBodyStrong">
              {`בקצב היעד היומי שלך (${minutes} דקות) — בערך ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}`}
            </AppText>
            {next ? (
              <AppText variant="heSmall" color="textSecondary">
                {`עד ${iso(next)} (${MEANING[next].replace(/\.$/, '')}): בערך ${formatMonths(est.monthsToNext)}.`}
              </AppText>
            ) : null}
            {minutes < 60 ? (
              <AppText variant="heSmall" color="textSecondary">
                {`ב-${doubledMinutes} דקות ביום: בערך ${formatMonths(doubled.monthsToTarget)} ל-${iso('B2')}.`}
              </AppText>
            ) : null}
            <AppText variant="heCaption" color="textTertiary">
              זו הערכה גסה, לא מדידה. כדי להגיע ל-B2 צריך גם הרבה שיחה אמיתית עם דוברי ערבית מחוץ לאפליקציה.
            </AppText>
          </View>
        ) : null}
      </View>
    </Card>
  );
}
