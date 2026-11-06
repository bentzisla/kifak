import { heG, SCALE_LEVELS } from '@app/core';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';

import { textAlignStart } from '@/features/lesson/components/layout';
import Animated, { FadeIn } from 'react-native-reanimated';

import { useAppStore } from '@/data';
import { AppText, Button, Card, Icon, ProgressBar, fonts, mk, mockBg2, useReduceMotion, useTheme } from '@/ui';

import { formatMonths, formatPaceMinutes, iso, MEANING, percentHe } from './levelFormat';
import { useLevel } from './useLevel';

/**
 * The learner's spoken-Arabic level (Profile > settings, docs/screens/profile.md §3). The card shows the level, what it
 * means and the five-step scale; the progress toward B2 and the time estimate appear only after the learner asks for
 * them, and the card is collapsed again on the next visit (local state).
 */
export function LevelCard({ testID = 'level-card', ladder = false }: { testID?: string; ladder?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const reduceMotion = useReduceMotion();
  const gender = useAppStore((s) => s.prefs.addressGender);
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
      ? `בקצב שלך: בערך ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}.`
      : `לפי היעד היומי: בערך ${formatMonths(est.monthsToTarget)} ל-${iso('B2')}.`;

  return (
    <Card variant="flat" style={[{ gap: theme.space.s5 }, ladder ? { paddingHorizontal: 0, paddingVertical: 0, backgroundColor: 'transparent' } : null]} testID={testID}>
      {ladder ? (
        <>
          <LevelLadder current={est.level} within={p - Math.floor(p)} />
          {est.openCatchUp > 0 ? (
            <AppText variant="heSmall" color="textSecondary" testID="level-catch-up">
              {est.openCatchUp === 1 ? 'שיעור השלמה אחד פתוח: הרמה תעלה אחריו.' : `${est.openCatchUp} שיעורי השלמה פתוחים: הרמה תעלה אחריהם.`}
            </AppText>
          ) : null}
        </>
      ) : (
        <>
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
        {est.openCatchUp > 0 ? (
          // ADR 0023 §5: the level waits for the catch-up lessons of the units already passed.
          <AppText variant="heSmall" color="textSecondary" testID="level-catch-up">
            {est.openCatchUp === 1
              ? 'שיעור השלמה אחד פתוח: הרמה תעלה אחריו.'
              : `${est.openCatchUp} שיעורי השלמה פתוחים: הרמה תעלה אחריהם.`}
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

        </>
      )}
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
              {`${est.completedLessons} מתוך ${est.plannedLessons} שיעורים`}
            </AppText>
            {next ? (
              <AppText variant="heCaption" color="textTertiary">
                {`עד ${iso(next)}: עוד כ-${Math.round(est.hoursToNext)} שעות לימוד.`}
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
              הערכה גסה. ל-B2 צריך גם הרבה שיחה אמיתית מחוץ לאפליקציה.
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

/** Short names for the ladder, as the mockup's "הרמה שלי". */
const LADDER_NAME: Record<string, string> = {
  'Pre-A1': 'בתחילת הדרך',
  A1: 'מתחיל · שיחה ראשונה',
  A2: 'מסתדר בחיי היום-יום',
  B1: 'מדבר על עצמך ועל העולם',
  B2: 'שיחה חופשית',
};

/**
 * The mockup's level map: the scale as a vertical ladder, each level a square badge with its name; the current one in the
 * unit colour with "כאן" and how far into it the learner is.
 */
function LevelLadder({ current, within }: { current: string; within: number }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const at = SCALE_LEVELS.indexOf(current as (typeof SCALE_LEVELS)[number]);
  return (
    <View testID="level-ladder" accessible accessibilityLabel={`הרמה הנוכחית ${current}`}>
      {SCALE_LEVELS.map((lv, i) => {
        const on = i === at;
        return (
          <View key={lv} style={{ flexDirection: 'row', alignItems: 'center', gap: mk(10), paddingVertical: mk(9) }}>
            <View style={{ width: mk(52), height: mk(52), borderRadius: mk(16), alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.primaryFill : mockBg2(c, colorScheme) }}>
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mk(lv.length > 2 ? 12 : 14), color: on ? c.onPrimaryFill : i < at ? c.text : c.textTertiary }}>{iso(lv)}</Text>
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mk(12.5), lineHeight: mk(18), color: on || i < at ? c.text : c.textTertiary, textAlign: textAlignStart }}>
                {LADDER_NAME[lv] ?? lv}
              </Text>
              {on ? (
                <Text testID="level-current" style={{ fontFamily: fonts.fontUi[800], fontSize: mk(11), lineHeight: mk(15), color: c.primary, textAlign: textAlignStart }}>
                  {`${heG('{אתה|את} כאן', gender)} · ${Math.round(within * 100)}%`}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
