import { addLocalDays } from '@app/core';
import { Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { today } from '@/data/store/helpers';
import { weekStartOf } from '@/data/sync/clientStats';
import { ltr } from '@/features/account/format';
import { mkFont, mkLine, mkRadius,  AppText, fonts, mk, mockBg2, useTheme } from '@/ui';

import { textAlignStart, rowFromRight } from '@/features/lesson/components/layout';

import { useLearningReport } from './useLearningReport';

const DAY_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'];

/**
 * The weekly learning report as the mockup's "השבוע שלך": three grey figure tiles (words that got stronger, how much of
 * the core is remembered, accuracy), a grey box saying what the accuracy means, and the week's XP as bars by day.
 * testIDs `learning-report`, `report-strengthened`, `report-core`, `report-core-at-risk`, `report-accuracy` stay.
 */
export function LearningReportCard() {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const report = useLearningReport();
  const xpHistory = useAppStore((s) => s.xpHistory);
  if (!report) return null;

  const hasData = report.strengthenedWeek > 0 || report.coreRetention !== null || report.accuracyWeek !== null;
  const bg2 = mockBg2(c, colorScheme);
  const tile = (value: string, label: string, testID: string) => (
    <View key={testID} style={{ flex: 1, borderRadius: mkRadius(16), backgroundColor: bg2, paddingVertical: mk(12), alignItems: 'center', gap: 2 }}>
      <Text testID={testID} style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(20), lineHeight: mkLine(26), color: c.text }}>
        {ltr(value)}
      </Text>
      <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(15), color: c.textSecondary, textAlign: 'center' }}>{label}</Text>
    </View>
  );
  const meaning =
    report.band === 'above'
      ? 'הדיוק שלך גבוה. אפשר להעלות את רמת האתגר, או לנסות שיעור מעמיק.'
      : report.band === 'below'
        ? 'הדיוק נמוך מהרגיל. אפשר להוריד את רמת האתגר, או לחזור על מה שנחלש.'
        : report.band === 'target'
          ? 'קושי טוב ללמידה: מספיק קשה כדי לזכור, לא קשה מדי.'
          : undefined;

  // This week's XP by day, from the first day of the week.
  const first = weekStartOf(today(new Date()));
  const days = DAY_LETTERS.map((l, i) => ({ l, xp: xpHistory[addLocalDays(first, i)] ?? 0 }));
  const max = Math.max(1, ...days.map((d) => d.xp));

  return (
    <View testID="learning-report" style={{ gap: mk(10) }}>
      {!hasData ? (
        <AppText variant="heSmall" color="textSecondary">
          עוד אין נתונים לשבוע הזה.
        </AppText>
      ) : (
        <>
          <View style={{ flexDirection: rowFromRight, gap: mk(8) }}>
            {tile(String(report.strengthenedWeek), 'מילים התחזקו', 'report-strengthened')}
            {report.coreRetention !== null ? tile(`${Math.round(report.coreRetention * 100)}%`, 'זוכר מהבסיס', 'report-core') : null}
            {report.accuracyWeek !== null ? tile(`${Math.round(report.accuracyWeek * 100)}%`, 'דיוק', 'report-accuracy') : null}
          </View>
          {report.coreAtRisk > 0 ? (
            <AppText variant="heSmall" color="warning" testID="report-core-at-risk">
              {report.coreAtRisk === 1 ? 'מילה חשובה אחת כדאי לרענן' : `${ltr(String(report.coreAtRisk))} מילים חשובות כדאי לרענן`}
            </AppText>
          ) : null}
          {meaning ? (
            <View style={{ borderRadius: mkRadius(18), backgroundColor: bg2, padding: mk(14), gap: mk(6) }}>
              <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(13.5), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart }}>מה זה אומר</Text>
              <Text style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(12.5), lineHeight: mkLine(19), color: c.textSecondary, textAlign: textAlignStart }}>{meaning}</Text>
            </View>
          ) : null}
        </>
      )}
      {/* Sunday at the start (right), as the week row on Today: `row-reverse` drew it on the left (UX audit 2026-11-21). */}
      <View style={{ flexDirection: rowFromRight, alignItems: 'flex-end', gap: mk(6), height: mk(60), marginTop: mk(10) }} testID="report-week-bars" accessible accessibilityLabel="XP השבוע לפי יום">
        {days.map((d) => (
          <View key={d.l} style={{ flex: 1, height: Math.max(mk(2), (d.xp / max) * mk(50)), borderRadius: mkRadius(3), backgroundColor: d.xp > 0 ? c.primaryFill : c.border }} />
        ))}
      </View>
      <View style={{ flexDirection: rowFromRight, gap: mk(6) }}>
        {days.map((d) => (
          <Text key={d.l} style={{ flex: 1, textAlign: 'center', fontFamily: fonts.fontUi[700], fontSize: mkFont(10), color: c.textTertiary }}>
            {d.l}
          </Text>
        ))}
      </View>
    </View>
  );
}
