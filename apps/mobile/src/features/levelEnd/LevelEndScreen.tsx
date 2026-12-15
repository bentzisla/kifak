import { LEVEL_LAST_UNIT, levelExtras, unitOfStep, type LineCefrLevel } from '@app/core';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getUnit, useAppStore } from '@/data';
import { characterImages } from '@/features/characters/art';
import { unitIdOf, unitLabelHe, useContinueAction } from '@/features/learn/ContinuePath';
import { LADDER_NAME, MEANING } from '@/features/learn/levelFormat';
import { goOnToHe, levelEndNextLine, spurSubtitle } from '@/features/learn/lineFormat';
import { usePathLine } from '@/features/learn/usePathLine';
import { useRunContinue } from '@/features/learn/useRunContinue';
import { endEdge, endPadding, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  AccentProvider, Icon, accentForUnit, fonts, mk, useTheme } from '@/ui';

/**
 * The end of a level (ADR 0036 §7; the design's "סוף A2: הבחירה"): shown once, after the session that closed the level.
 * The level's material is finished: what the level means, its speaking goals, and two ways on: Continue's next step (the
 * main button) or the level's extension words first (only when it has extension lessons). It never says the level is
 * proven: that stays in the level map (ADR 0027 §2).
 */
export function LevelEndScreen({ level }: { level: LineCefrLevel }) {
  const lastUnit = LEVEL_LAST_UNIT[level]!;
  return (
    <AccentProvider accent={accentForUnit(lastUnit)}>
      <LevelEnd level={level} lastUnit={lastUnit} />
    </AccentProvider>
  );
}

function LevelEnd({ level, lastUnit }: { level: LineCefrLevel; lastUnit: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const white = c.onPrimaryFill;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const runContinue = useRunContinue();
  const steps = useAppStore((s) => s.steps);
  const line = usePathLine();
  const next = useContinueAction();
  const extras = levelExtras(level, line.extensions);
  const goals = line.goals.filter((g) => g.goal.level === level);

  // Shown once per device: seen as soon as it is on screen.
  useEffect(() => {
    void useAppStore.getState().markLevelEndSeen(level);
  }, [level]);

  const closing = steps.findLast((step) => unitOfStep(step) === lastUnit);
  const unitLabel = unitLabelHe(lastUnit) ?? '';
  // The design's caption: the checkpoint that closes a level is the level's ("נקודת ביקורת של A2 · עברת").
  const caption = closing?.kind === 'checkpoint' ? `נקודת ביקורת של ${level} · עברת` : `${unitLabel} · הושלמה`;
  const nextUnit = unitIdOf(next);
  const nextLine = levelEndNextLine({ kind: next.kind, unitLabel: nextUnit ? unitLabelHe(nextUnit) : undefined, unitTitle: nextUnit ? getUnit(nextUnit)?.titleHe : undefined });
  const art = characterImages('samira', 'celebrate');
  const close = () => router.replace('/learn');

  return (
    <View testID="level-end" style={{ flex: 1, backgroundColor: c.primaryFill }}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + mk(14), paddingBottom: Math.max(mk(20), insets.bottom + mk(12)), paddingHorizontal: mk(16) }}>
        <View style={{ minHeight: mk(186) }}>
          {art ? (
            <Image
              source={art.full}
              contentFit="contain"
              contentPosition="bottom"
              accessible={false}
              style={{ position: 'absolute', [endEdge]: mk(-10), top: mk(40), width: mk(109), height: mk(143) }}
            />
          ) : null}
          <View style={{ [endPadding]: art ? mk(96) : mk(36), gap: mk(3) }}>
            <Text testID="level-end-caption" style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(16), color: white, opacity: 0.85, textAlign: textAlignStart, writingDirection: 'rtl' }}>
              {caption}
            </Text>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(22), lineHeight: mkLine(27), letterSpacing: -0.5, color: white, textAlign: textAlignStart, writingDirection: 'rtl' }}>
              {`סיימת את המסלול של ${level}`}
            </Text>
            <View style={{ alignSelf: 'flex-start', marginTop: mk(8), paddingHorizontal: mk(10), paddingVertical: mk(3.5), borderRadius: 999, backgroundColor: white }}>
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.primaryFill }}>{`רמת דיבור ${level}`}</Text>
            </View>
            <Text style={{ marginTop: mk(10), fontFamily: fonts.fontUi[500], fontSize: mkFont(12), lineHeight: mkLine(17.5), color: white, textAlign: textAlignStart, writingDirection: 'rtl' }}>
              <Text style={{ fontFamily: fonts.fontUi[800] }}>{`${LADDER_NAME[level]}. `}</Text>
              {MEANING[level]}
            </Text>
          </View>
        </View>

        {goals.length > 0 ? (
          <View testID="level-end-goals" style={{ marginTop: mk(12), paddingVertical: mk(10), paddingHorizontal: mk(11.5), borderRadius: mkRadius(17.5), backgroundColor: 'rgba(255,255,255,0.12)', gap: mk(4.4) }}>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(10.5), lineHeight: mkLine(16), color: white, opacity: 0.9, textAlign: textAlignStart }}>
              עכשיו אפשר
            </Text>
            {goals.map((g) => (
              <View key={g.goal.id} testID={`level-end-goal-${g.goal.id}`} accessible accessibilityLabel={`${g.goal.he}${g.state === 'reached' ? ', הושג' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: mk(7) }}>
                <View style={{ width: mk(16), height: mk(16), borderRadius: mkRadius(8), alignItems: 'center', justifyContent: 'center', backgroundColor: g.state === 'reached' ? white : 'transparent', borderWidth: g.state === 'reached' ? 0 : 1.5, borderColor: white }}>
                  {g.state === 'reached' ? <Icon name="check" size={mk(9.5)} color={c.primaryFill} strokeWidth={3.5} /> : null}
                </View>
                <Text style={{ flex: 1, fontFamily: fonts.fontUi[600], fontSize: mkFont(12), lineHeight: mkLine(17.5), color: white, textAlign: textAlignStart, writingDirection: 'rtl' }}>{g.goal.he}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={{ marginTop: mk(14), gap: mk(8) }}>
          <Pressable
            testID="level-end-continue"
            accessibilityRole="button"
            onPress={() => (next.kind === 'finished' ? close() : void runContinue('replace'))}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: mk(9), paddingVertical: mk(9), paddingHorizontal: mk(16), borderRadius: mkRadius(22), backgroundColor: white, transform: [{ scale: pressed ? 0.98 : 1 }] })}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(14.5), lineHeight: mkLine(19), color: c.primaryFill, textAlign: textAlignStart }}>{goOnToHe(level)}</Text>
              <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.5), lineHeight: mkLine(14.5), color: c.primaryFill, textAlign: textAlignStart, writingDirection: 'rtl' }}>{nextLine}</Text>
            </View>
            <Icon name="chevron" size={mk(16)} color={c.primaryFill} strokeWidth={2.75} />
          </Pressable>
          {extras ? (
            <Pressable
              testID="level-end-extras"
              accessibilityRole="button"
              onPress={() => router.replace({ pathname: '/extras/[level]', params: { level } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: mk(9), paddingVertical: mk(7), paddingHorizontal: mk(14.5), borderRadius: mkRadius(22), borderWidth: 2, borderColor: 'rgba(255,255,255,0.6)', opacity: pressed ? 0.8 : 1 })}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18), color: white, textAlign: textAlignStart }}>{`קודם עוד מילים של ${level}`}</Text>
                <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.5), lineHeight: mkLine(14.5), color: white, opacity: 0.9, textAlign: textAlignStart }}>{spurSubtitle(extras)}</Text>
              </View>
              <Icon name="chevron" size={mk(14.5)} color={white} strokeWidth={2.5} />
            </Pressable>
          ) : null}
        </View>
        {extras ? (
          <Text style={{ marginTop: mk(9), marginHorizontal: mk(3), fontFamily: fonts.fontUi[600], fontSize: mkFont(10.5), lineHeight: mkLine(15.5), color: white, opacity: 0.88, textAlign: textAlignStart, writingDirection: 'rtl' }}>
            אפשר גם וגם: המילים הנוספות מחכות בצד המסלול, ולא משנות את הרמה.
          </Text>
        ) : null}
      </ScrollView>
      <Pressable
        testID="level-end-close"
        accessibilityRole="button"
        accessibilityLabel="סגירה"
        onPress={close}
        hitSlop={8}
        style={{ position: 'absolute', top: insets.top + mk(10), [endEdge]: mk(12), width: mk(32), height: mk(32), borderRadius: mkRadius(16), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)' }}
      >
        <Icon name="close" size={mk(14.5)} color={white} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}
