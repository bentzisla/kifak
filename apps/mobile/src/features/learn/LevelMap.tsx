import { heG, LEVELS, PACE_LOOKBACK_DAYS, type Level } from '@app/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, ProgressBar, useTheme } from '@/ui';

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
export const iso = (s: string) => `\u2066${s}\u2069`;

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

function formatPaceMinutes(minutes: number): string {
  const rounded = minutes < 5 ? Math.round(minutes * 10) / 10 : Math.round(minutes);
  if (rounded === 1) return 'דקה אחת';
  if (rounded === 2) return 'שתי דקות';
  return `${rounded} דקות`;
}

function percentHe(fraction: number): string {
  return `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`;
}

/**
 * Full level map for Learn: position on Pre-A1→B2, lesson/hours progress, meaning, and a pace-based
 * time-to-B2 estimate (recent XP, falling back to the daily goal).
 */
export function LevelMap({ testID = 'level-map' }: { testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const goalMinutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const est = useLevel();
  const doubledMinutes = Math.min(120, Math.round(est.paceMinutesPerDay * 2));
  const doubled = useLevel(doubledMinutes);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const p = Math.max(0, Math.min(4, est.position));
  const ratio = p / 4;
  const next = est.nextLevel;
  const paceLine =
    est.paceSource === 'history'
      ? `בקצב שלך (ממוצע ${formatPaceMinutes(est.paceMinutesPerDay)} ביום ב-${PACE_LOOKBACK_DAYS} הימים האחרונים, ${est.paceActiveDays} ימי לימוד) — בערך ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}.`
      : `עדיין אין מספיק היסטוריה, אז לפי היעד היומי (${goalMinutes} דקות) — בערך ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}.`;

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
        <AppText variant="heCaption" color="textTertiary">
          הסולם הוא לפי CEFR לדיבור יומיומי (לא לקריאה ולכתיבה בערבית ספרותית).
        </AppText>
      </View>

      {/* Progress toward B2: lessons on the path + hours on the scale. */}
      <View style={{ gap: theme.space.s3 }} testID="level-progress">
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: theme.space.s3 }}>
          <AppText variant="heBodyStrong">ההתקדמות ל-{iso('B2')}</AppText>
          <AppText variant="heSmall" color="textSecondary" testID="level-progress-pct">
            {percentHe(est.fractionToTarget)}
          </AppText>
        </View>
        <ProgressBar ratio={est.fractionToTarget} variant="thin" />
        <AppText variant="heSmall" color="textSecondary" testID="level-lessons">
          {`${est.completedLessons} מתוך ${est.plannedLessons} שיעורים במסלול · כ-${Math.round(est.hoursDone)} מתוך ${Math.round(est.hoursDone + est.hoursToTarget)} שעות לימוד מודרך`}
        </AppText>
        {next ? (
          <AppText variant="heCaption" color="textTertiary">
            {`עד ${iso(next)}: עוד כ-${Math.round(est.hoursToNext)} שעות (${percentHe(est.fractionToNext)} בתוך הרמה הנוכחית).`}
          </AppText>
        ) : null}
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
            <AppText variant="heBodyStrong">{paceLine}</AppText>
            {next ? (
              <AppText variant="heSmall" color="textSecondary">
                {`עד ${iso(next)} (${MEANING[next].replace(/\.$/, '')}): בערך ${formatMonths(est.monthsToNext)}.`}
              </AppText>
            ) : null}
            {est.paceMinutesPerDay < 60 ? (
              <AppText variant="heSmall" color="textSecondary">
                {heG(
                  `אם {תכפיל|תכפילי} את הקצב (כ-${formatPaceMinutes(doubledMinutes)} ביום): בערך ${formatMonths(doubled.monthsToTarget)} ל-${iso('B2')}.`,
                  gender,
                )}
              </AppText>
            ) : null}
            <AppText variant="heCaption" color="textTertiary">
              זו הערכה גסה לפי זמן לימוד באפליקציה, לא מדידה. כדי להגיע ל-B2 צריך גם הרבה שיחה אמיתית עם דוברי ערבית מחוץ לאפליקציה.
            </AppText>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/**
 * Compact summary for Profile: same numbers as LevelMap, links to Learn for the full explanation.
 */
export function LevelSummary({ testID = 'level-summary' }: { testID?: string }) {
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const est = useLevel();
  const paceHint =
    est.paceSource === 'history'
      ? `לפי הקצב שלך · ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}`
      : `לפי היעד היומי · ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}`;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={heG(`הרמה ${est.level}, ${paceHint}. לפתיחת הפירוט במסך הלמידה`, gender)}
      onPress={() => router.push('/learn')}
    >
      <Card variant="flat" style={{ gap: theme.space.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.s3 }}>
          <View style={{ flex: 1, gap: theme.space.s1 }}>
            <AppText variant="heCaption" color="textSecondary">
              הרמה שלך
            </AppText>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space.s3 }}>
              <AppText variant="heH2" color="primary" testID="level-current">
                {iso(est.level)}
              </AppText>
              <AppText variant="heSmall" color="textSecondary">
                {percentHe(est.fractionToTarget)} ל-{iso('B2')}
              </AppText>
            </View>
          </View>
          <Icon name="chevron" size={20} color="textTertiary" />
        </View>
        <ProgressBar ratio={est.fractionToTarget} variant="thin" />
        <AppText variant="heSmall" color="textSecondary" numberOfLines={2}>
          {MEANING[est.level]}
        </AppText>
        <AppText variant="heCaption" color="textTertiary" testID="level-estimate">
          {`${est.completedLessons}/${est.plannedLessons} שיעורים · ${paceHint}`}
        </AppText>
        <AppText variant="heCaption" color="primary">
          {heG('לפירוט המלא — מסך הלמידה', gender)}
        </AppText>
      </Card>
    </Pressable>
  );
}
