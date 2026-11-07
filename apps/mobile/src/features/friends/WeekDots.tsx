import { View } from 'react-native';

import { AppText, mk, mockBg2, useTheme } from '@/ui';
import { rowFromRight } from '@/features/lesson/components/layout';

import { copy } from './copy';
import { HE_WEEKDAY, type FriendWeek } from './display';

const DOT = 14;
const CELL = 22;

/**
 * The seven days of a friend's week, Sunday first (docs/screens/friends.md §3.1). The state is told by SHAPE, not by
 * colour alone: active = a filled circle, a day that passed without activity = a thick ring on a sunken fill, a day to
 * come = a thin ring with no fill, today = one more outer ring. `labels` adds the weekday letters (the profile).
 * `decorative` hides it from screen readers when the surrounding row already says it in one label.
 */
export function WeekDots({ week, labels = false, decorative = false, testID }: { week: FriendWeek; labels?: boolean; decorative?: boolean; testID?: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const a11y = decorative
    ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
    : { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: copy.row.weekA11y(week.activeCount) };

  if (!labels) {
    // The mockup's `.wd`: 8-pt dots 3 pt apart, the first day at the right. Studied: ink. Missed: a grey dot with a ring.
    // To come: a hairline ring. Today: one more ink ring around it.
    const D = mk(8);
    return (
      <View testID={testID} style={{ flexDirection: rowFromRight, gap: mk(4), alignItems: 'center' }} {...a11y}>
        {week.days.map((day, i) => (
          <View
            key={i}
            testID={testID ? `${testID}-${i}-${day.state}${day.today ? '-today' : ''}` : undefined}
            style={{ width: D + 6, height: D + 6, borderRadius: (D + 6) / 2, alignItems: 'center', justifyContent: 'center', borderWidth: day.today ? 1.5 : 0, borderColor: c.text, marginHorizontal: day.today ? 0 : -3 }}
          >
            <View
              style={{
                width: D,
                height: D,
                borderRadius: D / 2,
                backgroundColor: day.state === 'active' ? c.text : day.state === 'missed' ? mockBg2(c, colorScheme) : 'transparent',
                borderWidth: day.state === 'active' ? 0 : day.state === 'missed' ? 2 : 1,
                borderColor: c.border,
              }}
            />
          </View>
        ))}
      </View>
    );
  }
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: 2 }} {...a11y}>
      {week.days.map((day, i) => (
        <View key={i} style={{ width: CELL, alignItems: 'center', gap: 2 }}>
          <View
            testID={testID ? `${testID}-${i}-${day.state}${day.today ? '-today' : ''}` : undefined}
            style={{
              width: CELL,
              height: CELL,
              borderRadius: CELL / 2,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: day.today ? 2 : 0,
              borderColor: day.today ? c.primary : 'transparent',
            }}
          >
            <View
              style={{
                width: DOT,
                height: DOT,
                borderRadius: DOT / 2,
                backgroundColor: day.state === 'active' ? c.primary : day.state === 'missed' ? c.bgSunken : 'transparent',
                borderWidth: day.state === 'active' ? 0 : day.state === 'missed' ? 2 : 1,
                borderColor: day.state === 'missed' ? c.outline : c.border,
              }}
            />
          </View>
          {labels ? (
            <AppText variant="heCaption" color={day.today ? 'primary' : 'textTertiary'}>
              {HE_WEEKDAY[i]}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
}
