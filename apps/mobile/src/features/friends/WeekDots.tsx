import { View } from 'react-native';

import { AppText, useTheme } from '@/ui';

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
  const { theme } = useTheme();
  const c = theme.colors;
  const a11y = decorative
    ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
    : { accessible: true, accessibilityRole: 'image' as const, accessibilityLabel: copy.row.weekA11y(week.activeCount) };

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
