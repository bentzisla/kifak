import { InviteCode, type InviteInfoResponse } from '@app/sync-protocol';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, Screen, useTheme } from '@/ui';

import { BackRow } from '../account/AccountParts';
import { shouldRememberInvite } from '../account/pendingInvite';
import { PersonAvatar } from '../account/PersonAvatar';
import { pendingInvite } from '../account/runtime';
import { actionErrorText, copy } from './copy';
import { personInitialSource, personName } from './display';
import { hapticSuccess } from './feedback';
import { HandleSheet } from './HandleSheet';
import { useFriendsAccess, useFriendsSession, useHandleGate } from './hooks';
import { RetryButton, SkeletonBlock, StatePanel } from './parts';
import { useFriendsStore } from './runtime';
import { SignInPrompt } from './SignInPrompt';
import { showToast, ToastHost } from './toast';

const first = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? '') : typeof v === 'string' ? v : '');

type Lookup = { kind: 'loading' } | { kind: 'ready'; info: InviteInfoResponse } | { kind: 'invalid' } | { kind: 'offline' } | { kind: 'error' };

/**
 * /add/[code] (docs/screens/add-friend.md §3.3), reached from `arabicduolingo://add/<code>` or the web path `/add/<code>`:
 * who invited, and a button to follow them. Signed out, it asks to sign in first and comes back here afterwards.
 * Invitations are never matched to anyone but the owner of the code, and an invalid, expired or blocked code all look alike.
 */
export function InviteLandingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const raw = first(params['code']).trim();
  const code = raw.toUpperCase();
  const { mode, userId } = useFriendsAccess();
  const onboarded = useAppStore((s) => s.prefs.onboarded);

  // A link opened before the learner could use it (not onboarded, or signed out) is remembered on this device, and opened
  // once after they are signed in (docs/screens/add-friend.md §2). Once it is on screen for a signed-in, onboarded learner
  // this IS that opening, so it is forgotten. A build without accounts has nothing to remember it for.
  const validCode = InviteCode.safeParse(code).success;
  useEffect(() => {
    if (mode === 'loading' || mode === 'unavailable' || !validCode) return;
    if (shouldRememberInvite({ onboarded, signedIn: mode === 'signed-in' })) void pendingInvite.remember(code);
    else void pendingInvite.clearIf(code);
  }, [mode, onboarded, validCode, code]);
  /** "Not now": the learner does not want this link, so it is not brought back later. */
  const notNow = useCallback(() => {
    void pendingInvite.clearIf(code);
    router.replace('/learn');
  }, [code, router]);

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/learn');
  }, [router]);

  if (mode === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="landing-loading" />
      </Screen>
    );
  }
  if (mode !== 'signed-in' || !userId) {
    const safeCode = /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : undefined;
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="landing-signed-out">
          <BackRow onPress={leave} testID="landing-back" />
          <SignInPrompt
            mode={mode === 'unavailable' ? 'unavailable' : mode === 'expired' ? 'expired' : 'signed-out'}
            from="invite"
            returnTo={safeCode ? `/add/${safeCode}` : undefined}
            title={copy.landing.titleAnonymous}
            body={copy.landing.signedOutBody}
          />
          <Button testID="landing-not-now" title={copy.landing.notNow} variant="ghost" size="lg" fullWidth onPress={notNow} />
        </View>
      </Screen>
    );
  }
  return <Landing userId={userId} code={code} onLeave={leave} onNotNow={notNow} />;
}

function Landing({ userId, code, onLeave, onNotNow }: { userId: string; code: string; onLeave: () => void; onNotNow: () => void }) {
  const { theme } = useTheme();
  const router = useRouter();
  const { actionsDisabled } = useFriendsSession(userId);
  const handleGate = useHandleGate();
  const valid = InviteCode.safeParse(code).success;
  const [lookup, setLookup] = useState<Lookup>(valid ? { kind: 'loading' } : { kind: 'invalid' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!valid) return;
    setLookup({ kind: 'loading' });
    const store = useFriendsStore.getState();
    await store.enter(userId);
    const res = await store.lookupInvite(code);
    if (res.ok) setLookup({ kind: 'ready', info: res.value });
    else if (res.reason === 'not_found') setLookup({ kind: 'invalid' });
    else if (res.reason === 'offline') setLookup({ kind: 'offline' });
    else setLookup({ kind: 'error' });
  }, [valid, userId, code]);

  useEffect(() => {
    void load();
  }, [load]);

  const follow = async (name: string) => {
    setBusy(true);
    const res = await useFriendsStore.getState().acceptInviteFlow(code, handleGate.ask);
    setBusy(false);
    if (!res.ok) {
      if (res.reason === 'not_found') setLookup({ kind: 'invalid' });
      else {
        const text = actionErrorText(res.reason);
        if (text) showToast(text, 'error');
      }
      return;
    }
    hapticSuccess();
    void pendingInvite.clearIf(code); // used: a learner who was not onboarded yet had it remembered too
    showToast(res.value.relation === 'following' ? copy.landing.success(name) : copy.landing.successPrivate(name), 'success');
    router.replace('/(tabs)/friends');
  };

  let body;
  if (lookup.kind === 'loading') {
    body = (
      <View style={{ gap: theme.space.s5, alignItems: 'center' }} testID="landing-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SkeletonBlock width={120} height={120} round />
        <SkeletonBlock width="60%" height={26} />
        <SkeletonBlock height={56} />
      </View>
    );
  } else if (lookup.kind === 'invalid') {
    body = (
      <StatePanel testID="landing-invalid" title={copy.landing.invalidTitle} body={copy.landing.invalidBody}>
        <RetryButton title={copy.back} onPress={onLeave} testID="landing-invalid-back" />
      </StatePanel>
    );
  } else if (lookup.kind === 'offline' || lookup.kind === 'error') {
    body = (
      <StatePanel icon={lookup.kind === 'offline' ? 'cloud' : 'friends'} testID="landing-offline" title={lookup.kind === 'offline' ? copy.offlineEmptyTitle : copy.errorTitle} body={lookup.kind === 'offline' ? copy.landing.offline : undefined}>
        <RetryButton title={copy.retry} onPress={() => void load()} testID="landing-retry" />
      </StatePanel>
    );
  } else {
    const { inviter, relation } = lookup.info;
    const name = personName(inviter);
    const avatar = <PersonAvatar name={personInitialSource(inviter)} userId={inviter.id} size="xl" />;
    if (relation === 'self') {
      body = (
        <View style={{ alignItems: 'center', gap: theme.space.s5 }} testID="landing-self">
          {avatar}
          <AppText variant="heBody" style={{ textAlign: 'center' }}>
            {copy.landing.self}
          </AppText>
          <Button title={copy.back} size="lg" fullWidth onPress={onLeave} />
        </View>
      );
    } else if (relation === 'following' || relation === 'requested') {
      body = (
        <View style={{ alignItems: 'center', gap: theme.space.s5 }} testID="landing-already">
          {avatar}
          <AppText variant="heBody" style={{ textAlign: 'center' }}>
            {relation === 'following' ? copy.landing.already(name) : copy.landing.alreadyRequested(name)}
          </AppText>
          <Button testID="landing-profile" title={copy.landing.viewProfile} size="lg" fullWidth onPress={() => router.replace(`/friend/${inviter.id}`)} />
        </View>
      );
    } else {
      body = (
        <View style={{ alignItems: 'center', gap: theme.space.s5 }} testID="landing-ready">
          {avatar}
          <AppText variant="heH1" accessibilityRole="header" style={{ textAlign: 'center' }} testID="landing-title">
            {copy.landing.title(name)}
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            {copy.landing.body(name)}
          </AppText>
          <View style={{ alignSelf: 'stretch', gap: theme.space.s3 }}>
            <Button testID="landing-follow" title={copy.landing.follow(name)} size="lg" fullWidth loading={busy} disabled={actionsDisabled} onPress={() => void follow(name)} />
            <Button testID="landing-not-now" title={copy.landing.notNow} variant="ghost" size="lg" fullWidth disabled={busy} onPress={onNotNow} />
            {actionsDisabled ? (
              <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
                {copy.landing.offline}
              </AppText>
            ) : null}
          </View>
        </View>
      );
    }
  }

  return (
    <View style={{ flex: 1 }} testID="landing-screen">
      <Screen scroll>
        <View style={{ gap: theme.space.s5 }}>
          <BackRow onPress={onLeave} testID="landing-back" />
          {body}
        </View>
      </Screen>
      <HandleSheet {...handleGate.sheetProps} />
      <ToastHost />
    </View>
  );
}
