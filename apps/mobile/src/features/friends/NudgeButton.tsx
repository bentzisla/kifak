import { Pressable, Text } from 'react-native';

import { mkFont, mkLine, mkRadius,  Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight } from '@/features/lesson/components/layout';

import { nudgeCopy } from './nudgeCopy';
import type { NudgeState } from './nudgeRules';

/**
 * The small "עידוד" pill of a friend who has not studied today (ADR 0010 §2; the mockup's `.nbtn`: grey, a hand and the
 * word). `can`: opens the sheet; `sent`: disabled and reads "נשלח היום ✓". Renders nothing for the other states (no hint
 * that nudging exists for people who are not mutual friends).
 */
export function NudgeButton({ userId, state, name, onPress }: { userId: string; state: NudgeState; name: string; onPress: () => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  if (state !== 'can' && state !== 'sent') return null;
  const sent = state === 'sent';
  return (
    <Pressable
      testID={`nudge-${userId}`}
      accessibilityRole="button"
      accessibilityState={{ disabled: sent }}
      accessibilityLabel={sent ? nudgeCopy.sentToday : nudgeCopy.buttonA11y(name)}
      disabled={sent}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => ({
        flexDirection: rowFromRight,
        alignItems: 'center',
        gap: mk(4),
        borderRadius: mkRadius(14),
        paddingVertical: mk(5),
        paddingHorizontal: mk(10),
        backgroundColor: mockBg2(c, colorScheme),
        opacity: sent ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {sent ? null : <Icon name="hand" size={mk(15)} color="text" />}
      <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.text }}>{sent ? nudgeCopy.sentToday : nudgeCopy.button}</Text>
    </Pressable>
  );
}
