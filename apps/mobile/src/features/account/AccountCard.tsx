import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Card, Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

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
/**
 * `compact`: the mockup's `.acct` row at the top of Settings: an arch with the initial, the name and how the progress is
 * kept, and a "‹".
 */
export function AccountCard({ compact = false }: { compact?: boolean } = {}) {
  const { theme, colorScheme } = useTheme();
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

  if (compact) {
    const c = theme.colors;
    const initial = signedIn ? personInitialSource(person).trim().charAt(0) : '';
    return (
      <Pressable
        testID="settings-account"
        accessibilityRole="button"
        accessibilityLabel={unavailable ? `${title}. ${body}` : `${title}, ${body}. לפתיחת ניהול החשבון`}
        accessibilityState={{ disabled: unavailable }}
        disabled={unavailable}
        onPress={() => router.push('/account?from=profile')}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: mk(10),
          paddingVertical: mk(10),
          paddingHorizontal: mk(12),
          borderRadius: mkRadius(18),
          backgroundColor: mockBg2(c, colorScheme),
          opacity: unavailable ? 0.7 : pressed ? 0.8 : 1,
        })}
      >
        <View
          style={{
            width: mk(40),
            height: mk(46),
            borderTopLeftRadius: mkRadius(20),
            borderTopRightRadius: mkRadius(20),
            borderBottomLeftRadius: mkRadius(8),
            borderBottomRightRadius: mkRadius(8),
            backgroundColor: signedIn ? c.primaryFill : c.primarySoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {initial ? (
            <AppText variant="heH3" style={{ color: c.onPrimaryFill, fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: mkLine(24) }}>
              {initial}
            </AppText>
          ) : (
            <Icon name={expired ? 'info' : 'user'} size={mk(20)} color={unavailable ? 'textTertiary' : 'primary'} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="heH3" color={unavailable ? 'textSecondary' : 'text'} style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(14), lineHeight: mkLine(19) }}>
            {title}
          </AppText>
          <AppText variant="heSmall" color="textSecondary" style={{ fontSize: mkFont(11.5), lineHeight: mkLine(16) }}>
            {body}
          </AppText>
        </View>
        {unavailable ? null : (
          <AppText variant="heSmall" color="textSecondary" style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13) }}>
            ‹
          </AppText>
        )}
      </Pressable>
    );
  }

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
