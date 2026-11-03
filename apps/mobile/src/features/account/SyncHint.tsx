import { useRouter } from 'expo-router';
import { Pressable } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Icon, useTheme } from '@/ui';

import { copy } from './copy';
import { useAccountStore } from './runtime';
import { showSyncHint } from './syncHintPolicy';

/**
 * A small chip beside the streak on Learn when this device was signed in to an account and no longer is (signed out,
 * or the session expired), so its progress is not being saved to the account (`showSyncHint`). Quiet on purpose
 * (Ben, 2026-11-03: "nice, not nagging"): no colour, no dismiss, no popup, just a cloud with a line through it and two
 * words; a tap opens the account screen, which explains and offers "continue with Google". Gone once signed in again.
 */
export function SyncHint() {
  const { theme } = useTheme();
  const router = useRouter();
  const initialized = useAccountStore((s) => s.initialized);
  const status = useAccountStore((s) => s.status);
  const accountOwner = useAppStore((s) => s.accountOwner);
  if (!showSyncHint({ initialized, status, accountOwner })) return null;
  return (
    <Pressable
      testID="learn-sync-hint"
      onPress={() => router.push('/account?from=profile')}
      accessibilityRole="button"
      accessibilityLabel={copy.syncHint.label}
      hitSlop={6}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s2,
        minHeight: 36,
        paddingHorizontal: theme.space.s3,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.bgSunken,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Icon name="cloudOff" size={16} color="textSecondary" />
      <AppText variant="heSmall" color="textSecondary" maxFontSizeMultiplier={1.4}>
        {copy.syncHint.text}
      </AppText>
    </Pressable>
  );
}
