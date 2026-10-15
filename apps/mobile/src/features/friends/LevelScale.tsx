import { SCALE_LEVELS } from '@app/core';
import { View } from 'react-native';

import { AppText, Icon, useTheme } from '@/ui';

import { copy } from './copy';
import { ltr } from '../account/format';

/** Keep Latin level names in their own left-to-right run inside Hebrew text. */
export const levelText = (s: string): string => ltr(s);

/**
 * The five-level scale (Pre-A1 to B2) with a marker at `position`, as in the learner's own level map but without the
 * explanations and the time estimate: it only says where this person is. Position 0 to B2 (4); a learner past B2 sits at the end.
 */
export function LevelScale({ level, position }: { level: string; position: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const top = SCALE_LEVELS.length - 1;
  const p = Math.max(0, Math.min(top, position));
  const ratio = p / top;
  return (
    <View accessible accessibilityLabel={copy.profile.levelA11y(level)} style={{ gap: theme.space.s3 }} testID="friend-level-scale">
      <View style={{ paddingHorizontal: '10%' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', height: 20 }}>
          <View style={{ position: 'absolute', start: 0, end: 0, height: 6, borderRadius: 3, backgroundColor: c.bgSunken, borderWidth: 1, borderColor: c.border }} />
          <View style={{ flex: ratio, height: 6, borderRadius: 3, backgroundColor: c.primary }} />
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: c.surface, borderWidth: 4, borderColor: c.primary, marginHorizontal: -10 }} />
          <View style={{ flex: 1 - ratio }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {SCALE_LEVELS.map((lv, i) => {
          const reached = p >= i;
          const isCurrent = lv === level;
          return (
            <View key={lv} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
              {lv === 'B2' ? <Icon name="flag" size={14} color={reached ? 'primary' : 'textTertiary'} /> : null}
              <AppText variant={isCurrent ? 'heSmall' : 'heCaption'} color={isCurrent ? 'primary' : reached ? 'text' : 'textTertiary'} style={{ textAlign: 'center' }}>
                {levelText(lv)}
              </AppText>
            </View>
          );
        })}
      </View>
    </View>
  );
}
