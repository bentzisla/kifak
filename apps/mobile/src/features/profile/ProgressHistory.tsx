import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { HISTORY_RANGES, historyXpSeries, toLocalDay, weekdaySun0, type HistoryRange } from '@app/core';
import { deviceTimeZone, useAppStore } from '@/data';
import { DayBars } from '@/features/friends/DayBars';
import { AppText, Card, useTheme } from '@/ui';

import { ownDayBars } from './ownDayBars';
import { SegmentedRow } from './parts';

/** Hebrew weekday letters, Sunday first (civil week in this locale). */
const HE_WEEKDAY = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

const CHART_H = 120;
const ZERO_STUB = 4;

function heDate(day: string): string {
  const [, m, d] = day.split('-');
  return `${Number(d)}.${Number(m)}`;
}

function barLabel(day: string, range: HistoryRange, index: number): string {
  if (range === 7) return HE_WEEKDAY[weekdaySun0(day)] ?? '';
  if (index === 0 || index === range - 1 || index % 7 === 0) return heDate(day);
  return '';
}

/**
 * Daily XP for the last 7 or 30 local days. Idle days are drawn as a zero stub so the
 * series never looks like missing data. View bars (no chart library).
 */
export function ProgressHistory() {
  const { theme } = useTheme();
  const c = theme.colors;
  const [range, setRange] = useState<HistoryRange>(7);
  const xpHistory = useAppStore((s) => s.xpHistory);
  const todayXp = useAppStore((s) => s.todayXp);

  const series = useMemo(() => {
    const today = toLocalDay(new Date(), deviceTimeZone());
    return historyXpSeries(xpHistory, today, range);
  }, [xpHistory, range, todayXp]);

  // The 7-day tab is the shared `DayBars` (XP per day). The store keeps no sessions per day, so that row is left out.
  const bars = useMemo(() => ownDayBars(xpHistory, toLocalDay(new Date(), deviceTimeZone())), [xpHistory, todayXp]);

  const maxXp = Math.max(0, ...series.map((p) => p.xp));
  const total = series.reduce((s, p) => s + p.xp, 0);
  const activeDays = series.filter((p) => p.xp > 0).length;
  const today = series.at(-1)?.day;

  const barHeight = (xp: number): number => {
    if (maxXp <= 0 || xp <= 0) return ZERO_STUB;
    return Math.max(ZERO_STUB, Math.round((xp / maxXp) * CHART_H));
  };

  const a11y = `XP ב-${range} הימים האחרונים. סה״כ ${total} XP ב-${activeDays} ימים עם פעילות. ימים בלי למידה מוצגים כ־0.`;

  return (
    <Card variant="flat" style={{ gap: theme.space.s5 }} testID="progress-history">
      <SegmentedRow<HistoryRange>
        title="XP לפי יום"
        value={range}
        onChange={setRange}
        options={HISTORY_RANGES.map((n) => ({
          value: n,
          label: `${n} ימים`,
          testID: `history-range-${n}`,
        }))}
      />

      {range === 7 ? (
        <DayBars days={bars} showSessions={false} testID="history-day-bars" />
      ) : (
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={a11y}
          style={{ gap: theme.space.s2 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <AppText variant="heCaption" color="textTertiary" style={{ fontVariant: ['tabular-nums'] }}>
              {maxXp > 0 ? String(maxXp) : '0'}
            </AppText>
            <AppText variant="heCaption" color="textTertiary">
              XP
            </AppText>
          </View>

          <View style={{ height: CHART_H, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                start: 0,
                end: 0,
                bottom: 0,
                height: 2,
                backgroundColor: c.border,
              }}
            />
            {series.map((p) => {
              const empty = p.xp <= 0;
              const isToday = p.day === today;
              return (
                <View
                  key={p.day}
                  testID={`history-bar-${p.day}`}
                  accessibilityElementsHidden
                  style={{
                    flex: 1,
                    height: barHeight(p.xp),
                    borderTopStartRadius: theme.radius.xs,
                    borderTopEndRadius: theme.radius.xs,
                    backgroundColor: empty ? c.outline : isToday ? c.primary : c.xp,
                    minHeight: ZERO_STUB,
                  }}
                />
              );
            })}
          </View>

          <View style={{ flexDirection: 'row', gap: 2 }}>
            {series.map((p, i) => (
              <View key={p.day} style={{ flex: 1, alignItems: 'center', minHeight: 18 }}>
                <AppText variant="heCaption" color={p.day === today ? 'primary' : 'textTertiary'} style={{ textAlign: 'center' }}>
                  {barLabel(p.day, range, i)}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      )}

      <AppText testID="history-total" variant="heSmall" color="textSecondary">
        {total === 0
          ? `עוד אין XP ב-${range} הימים האחרונים. כל יום מוצג כ־0.`
          : `סה״כ ${total} XP ב-${range} הימים האחרונים · ${activeDays} ימים פעילים`}
      </AppText>
    </Card>
  );
}
