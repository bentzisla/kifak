import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, useTheme } from '@/ui';

import { personInitialSource, personName } from '@/features/friends/display';

import { copy, g } from './copy';
import { PersonAvatar } from './PersonAvatar';
import { useAccountStore } from './runtime';
import { syncedText } from './syncLine';

/**
 * The account entry at the top of Profile's settings (docs/screens/account.md §3.4). Tapping it opens /account.
 * In a build without a backend or Google client ids it is a quiet, disabled "not available" card, and learning never
 * depends on it.
 */
export function AccountCard() {
  const { theme } = useTheme();
  const router = useRouter();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const prefsName = useAppStore((s) => s.prefs.name);
  const status = useAccountStore((s) => s.status);
  const initialized = useAccountStore((s) => s.initialized);
  const user = useAccountStore((s) => s.user);
  const lastSyncAt = useAppStore((s) => s.lastSyncAt);

  if (!initialized) return null; // the local state is read in a moment; no flash of the wrong card

  const unavailable = status === 'unavailable';
  const signedIn = status === 'signed-in';
  const expired = status === 'expired';
  // The name the learner chose in the app, else the account's; a new account may have none, then the @handle, then "ללא שם".
  const person = { displayName: prefsName?.trim() || user?.displayName || '', handle: user?.handle ?? null };
  const name = personName(person);

  const title = signedIn ? name : expired ? copy.card.expiredTitle : copy.title;
  const body = unavailable
    ? copy.card.unavailableBody
    : signedIn
      ? `${g(copy.card.signedInStatus, gender)} · ${syncedText(lastSyncAt, Date.now())}`
      : expired
        ? copy.card.expiredBody
        : copy.card.signedOutBody;

  const leading = signedIn ? (
    <PersonAvatar name={personInitialSource(person)} userId={user?.id ?? ''} size="md" photoUrl={user?.avatarUrl} showPhoto />
  ) : (
    <View style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={expired ? 'info' : 'user'} size={28} color={unavailable ? 'textTertiary' : 'primary'} />
    </View>
  );

  return (
    <Pressable
      testID="account-card-entry"
      accessibilityRole="button"
      accessibilityLabel={unavailable ? `${title}. ${body}` : `${title}, ${body}. לפתיחת ניהול החשבון`}
      accessibilityState={{ disabled: unavailable }}
      disabled={unavailable}
      onPress={() => router.push('/account?from=profile')}
    >
      <Card variant="flat" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, opacity: unavailable ? 0.7 : 1 }}>
        {leading}
        <View style={{ flex: 1 }}>
          <AppText variant="heH3" color={unavailable ? 'textSecondary' : 'text'}>
            {title}
          </AppText>
          <AppText variant="heSmall" color="textSecondary">
            {body}
          </AppText>
        </View>
        {unavailable ? null : <Icon name="chevron" size={20} color="textSecondary" />}
      </Card>
    </Pressable>
  );
}
