import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { AppText, Button, useTheme } from '@/ui';

import { copy } from './copy';
import { StatePanel } from './parts';

/** `/account` with a way back: after signing in, `returnTo` (a route on the account screen's closed list) is where the learner lands. */
export const accountHref = (from: 'friends' | 'invite', returnTo?: string): string =>
  `/account?from=${from}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`;

/**
 * What the friends screens show to someone who cannot use them yet (docs/screens/friends.md §3.2): a guest or an expired
 * session gets the sign-in call to action, a build without a backend gets a quiet note. No request is made for either.
 */
export function SignInPrompt({
  mode,
  returnTo,
  from = 'friends',
  title = copy.signedOut.title,
  body = copy.signedOut.body,
}: {
  mode: 'unavailable' | 'signed-out' | 'expired';
  returnTo?: string;
  from?: 'friends' | 'invite';
  title?: string;
  body?: string;
}) {
  const router = useRouter();
  const { theme } = useTheme();

  if (mode === 'unavailable') {
    return <StatePanel testID="friends-unavailable" title={copy.signedOut.title} body={copy.unavailable} />;
  }
  return (
    <StatePanel testID={mode === 'expired' ? 'friends-expired' : 'friends-signed-out'} title={title} body={mode === 'expired' ? copy.expired : body}>
      <View style={{ alignSelf: 'stretch', gap: theme.space.s4 }}>
        <Button testID="friends-signin" title={copy.signedOut.cta} size="lg" fullWidth onPress={() => router.push(accountHref(from, returnTo) as never)} />
        <AppText variant="heCaption" color="textSecondary" style={{ textAlign: 'center' }}>
          {copy.signedOut.note}
        </AppText>
      </View>
    </StatePanel>
  );
}
