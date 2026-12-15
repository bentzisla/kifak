import { goalSayings, nextGoal } from '@app/core';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { rowFromRight, startEdge, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius, fonts, mk, useTheme, balancedProps, balancedStyle } from '@/ui';

import { goalLeftHe } from './lineFormat';
import { usePathLine } from './usePathLine';

/** A goal's lessons show as one segment each up to this many; past it, one bar. */
const SEGMENTS_MAX = 12;

/**
 * Today's pull forward (ADR 0036 §3): the next speaking goal under Continue, with its level, the lessons left to it, its
 * sentences in Arabic and a bar of its lessons. A tap opens the path at the goal. Nothing when every goal is reached or the
 * next one waits for units that are not written yet.
 */
export function NextGoalCard() {
  const { theme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const goal = nextGoal(usePathLine().goals);
  if (!goal) return null;
  const arabic = goalSayings(goal.goal, lexicon, gender)
    .map((s) => s.ar)
    .join(' · ');
  const left = goalLeftHe(goal.stepsLeft);
  const share = goal.stepsDone / Math.max(1, goal.stepsTotal);
  return (
    <Pressable
      testID="today-next-goal"
      accessibilityRole="button"
      accessibilityLabel={`היעד הבא בדיבור, ${goal.goal.level}, ${left}: ${goal.goal.he}`}
      onPress={() => router.navigate({ pathname: '/path', params: { focus: 'goal' } })}
      style={({ pressed }) => ({
        paddingTop: mk(10),
        paddingBottom: mk(11.5),
        paddingHorizontal: mk(13),
        borderRadius: mkRadius(19),
        backgroundColor: c.markSoft,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(7) }}>
        <View
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{ width: mk(10), height: mk(10), marginHorizontal: mk(1.5), transform: [{ rotate: '45deg' }], backgroundColor: c.bg, borderWidth: 2.5, borderColor: c.text }}
        />
        <Text style={{ flex: 1, fontFamily: fonts.fontUi[800], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.onMarkSoft, textAlign: textAlignStart }}>
          {`היעד הבא בדיבור · ${goal.goal.level}`}
        </Text>
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.onMarkSoft }}>{left}</Text>
      </View>
      <Text {...balancedProps} style={[{ marginTop: mk(3), fontFamily: fonts.fontUi[800], fontSize: mkFont(14.2), lineHeight: mkLine(19.7), color: c.text, textAlign: textAlignStart, writingDirection: 'rtl' }, balancedStyle]}>
        {goal.goal.he}
      </Text>
      {arabic ? (
        <Text accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(12.4), lineHeight: mkLine(22), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
          {arabic}
        </Text>
      ) : null}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: rowFromRight, gap: mk(3), marginTop: mk(6.5) }}>
        {goal.stepsTotal <= SEGMENTS_MAX ? (
          Array.from({ length: goal.stepsTotal }, (_, i) => (
            <View key={i} style={{ flex: 1, height: mk(4.4), borderRadius: mkRadius(2.2), backgroundColor: c.text, opacity: i < goal.stepsDone ? 1 : 0.14 }} />
          ))
        ) : (
          <View style={{ flex: 1, height: mk(4.4), borderRadius: mkRadius(2.2), overflow: 'hidden' }}>
            <View style={[StyleSheet.absoluteFill, { backgroundColor: c.text, opacity: 0.14 }]} />
            <View style={{ position: 'absolute', top: 0, bottom: 0, [startEdge]: 0, width: `${Math.round(share * 100)}%`, backgroundColor: c.text }} />
          </View>
        )}
      </View>
    </Pressable>
  );
}
