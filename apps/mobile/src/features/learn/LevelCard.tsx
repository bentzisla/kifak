import { heG, PACE_LOOKBACK_DAYS, SCALE_LEVELS } from '@app/core';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useAppStore } from '@/data';
import { AppText, Button, Card, Icon, ProgressBar, useReduceMotion, useTheme } from '@/ui';

import { formatMonths, formatPaceMinutes, iso, MEANING, percentHe } from './levelFormat';
import { useLevel } from './useLevel';

/**
 * The learner's spoken-Arabic level (Profile > settings, docs/screens/profile.md §3). The card shows the level, what it
 * means and the five-step scale; the progress toward B2 and the time estimate appear only after the learner asks for
 * them, and the card is collapsed again on the next visit (local state).
 */
export function LevelCard({ testID = 'level-card' }: { testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const reduceMotion = useReduceMotion();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const goalMinutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const est = useLevel();
  const doubledMinutes = Math.min(120, Math.round(est.paceMinutesPerDay * 2));
  const doubled = useLevel(doubledMinutes);
  const [expanded, setExpanded] = useState(false);
  // The Profile tab stays mounted: collapse when the learner leaves, so every entry to the screen starts collapsed.
  useFocusEffect(useCallback(() => () => setExpanded(false), []));
  const top = SCALE_LEVELS.length - 1;
  const p = Math.max(0, Math.min(top, est.position));
  const ratio = p / top;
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
          {SCALE_LEVELS.map((lv, i) => {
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

      <Button
        testID="level-progress-toggle"
        title={expanded ? `הסתרת ההתקדמות ל-${iso('B2')}` : `הצגת ההתקדמות ל-${iso('B2')}`}
        variant="secondary"
        size="sm"
        fullWidth
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((open) => !open)}
      />

      {expanded ? (
        <Animated.View
          entering={reduceMotion ? undefined : FadeIn.duration(200)}
          style={{ gap: theme.space.s5 }}
          testID="level-details"
        >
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

          <View style={{ gap: theme.space.s3, borderTopWidth: 1, borderTopColor: c.border, paddingTop: theme.space.s4 }} testID="level-estimate">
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
            <AppText variant="heCaption" color="textTertiary">
              הסולם הוא לפי CEFR לדיבור יומיומי (לא לקריאה ולכתיבה בערבית ספרותית).
            </AppText>
          </View>
        </Animated.View>
      ) : null}
    </Card>
  );
}
