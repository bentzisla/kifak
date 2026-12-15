import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { deviceTimeZone, useAppStore } from '@/data';
import { mkFont, mkLine,  AppText, Icon, mk, useNow, useTheme } from '@/ui';
import { toLocalDay } from '@app/core';

import { ringState } from './continueHero';
import { weekStrip, type WeekDayState } from './weekStrip';

const DOT = mk(26);
const STROKE = mk(2.5);

/**
 * Today's week strip (docs/plans/2026-11-redesign.md, screen 1): seven days from Sunday, a filled ink disc with a check
 * for a day with practice, an empty ring for a missed one, and today as the daily-goal ring. It shows keeping at it
 * without the pressure of a lone streak number.
 */
export function WeekStrip({ onFill = false }: { onFill?: boolean } = {}) {
  const { theme } = useTheme();
  const now = useNow(60_000);
  const xpHistory = useAppStore((s) => s.xpHistory);
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const days = weekStrip(toLocalDay(new Date(now), deviceTimeZone()), xpHistory);
  const goal = ringState(todayXp, goalXp);
  const doneDays = days.filter((d) => d.state === 'done').length + (todayXp > 0 ? 1 : 0);
  return (
    <View
      testID="week-strip"
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`השבוע: ${doneDays} ימים עם תרגול. ${goal.reached ? 'היעד היומי הושלם' : `היעד היומי: ${goal.done} מתוך ${goal.goal} XP`}`}
      style={{ flexDirection: 'row', justifyContent: 'space-between' }}
    >
      {days.map((d) => (
        <View key={d.day} style={{ alignItems: 'center', gap: 4, flex: 1 }}>
          <AppText variant="heCaption" style={{ color: onFill ? 'rgba(255,255,255,0.8)' : d.state === 'today' ? theme.colors.text : theme.colors.textTertiary, fontFamily: 'Heebo_700Bold', fontSize: mkFont(10.5), lineHeight: mkLine(14) }}>
            {d.letter}
          </AppText>
          <Dot state={d.state} fraction={goal.fraction} reached={goal.reached} onFill={onFill} />
        </View>
      ))}
    </View>
  );
}

/** `onFill`: on the unit's colour (the lesson end's week card): white discs and translucent rings. */
function Dot({ state, fraction, reached, onFill }: { state: WeekDayState; fraction: number; reached: boolean; onFill: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const line = onFill ? 'rgba(255,255,255,0.4)' : c.border;
  if (state === 'done' || (state === 'today' && reached)) {
    return (
      <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: onFill ? c.onPrimaryFill : c.text, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="check" size={mk(13)} color={onFill ? 'primaryFill' : 'bg'} strokeWidth={3} />
      </View>
    );
  }
  if (state === 'today') {
    const r = (DOT - STROKE) / 2;
    const circ = 2 * Math.PI * r;
    return (
      <Svg width={DOT} height={DOT}>
        <Circle cx={DOT / 2} cy={DOT / 2} r={r} stroke={line} strokeWidth={STROKE} fill="none" />
        <Circle
          cx={DOT / 2}
          cy={DOT / 2}
          r={r}
          stroke={onFill ? c.onPrimaryFill : c.primary}
          strokeWidth={STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - Math.max(0.02, fraction))}
          transform={`rotate(-90 ${DOT / 2} ${DOT / 2})`}
        />
      </Svg>
    );
  }
  return <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: mk(2), borderColor: line }} />;
}
