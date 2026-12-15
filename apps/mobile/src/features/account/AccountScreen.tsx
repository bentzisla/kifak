import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Linking, Platform, Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { reportError } from '@/features/errors/report';
import { mkFont, mkLine, mkRadius,  AppText, Button, Card, Icon, Screen, SheetGrabber, SheetRise, Star8, fonts, mk, useTheme } from '@/ui';
import { textAlignStart } from '@/features/lesson/components/layout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { personInitialSource, personName } from '@/features/friends/display';
import { FriendsSettingsLink } from '@/features/friends/FriendsSettingsLink';

import { AccountIcon } from './AccountIcon';
import { AccountNotice } from './AccountNotice';
import { Benefits, BackRow, InfoCard } from './AccountParts';
import { copy, g } from './copy';
import { ltr } from './format';
import { requestGoogleIdToken } from './google';
import { GoogleSignInButton } from './GoogleSignInButton';
import type { GoogleIdTokenResult } from './googleTypes';
import { rememberAfterSignIn, takeAfterSignIn } from './handoff';
import { destinationAfterRestore, destinationAfterSignIn, destinationOnLeave, parseAccountEntry, type AccountEntry } from './navigation';
import { PersonAvatar } from './PersonAvatar';
import { accountConfig, authStorage, pendingInvite, privacyPolicyUrl, useAccountStore } from './runtime';
import { SignOutModal } from './SignOutModal';
import { SyncCard } from './SyncCard';
import { useOnline } from './useOnline';

type SignInError = 'network' | 'server' | 'google' | 'unverified' | 'misconfigured';

/** `?signInError=` of the web redirect's failure page: `unverified` (the Google email is not verified), else any value is the generic one. */
const redirectError = (raw: string | undefined): SignInError | null => (raw === 'unverified' ? 'unverified' : raw ? 'google' : null);

const first = (v: unknown): string | undefined => (Array.isArray(v) ? (typeof v[0] === 'string' ? v[0] : undefined) : typeof v === 'string' ? v : undefined);

const sessionStore = (): Storage | undefined => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};

const announce = (text: string) => {
  if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
};

const successHaptic = () => {
  if (Platform.OS === 'web') return; // the browser blocks vibration without a tap on the page, and logs it
  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
    /* haptics are not available on web and some devices */
  });
};

/** /account: the optional account. Signed out: what it gives and Google sign-in. Signed in: the account card. */
export function AccountScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const rawFrom = first(params['from']);
  const rawReturnTo = first(params['returnTo']);
  const entry = useMemo(() => parseAccountEntry({ from: rawFrom, returnTo: rawReturnTo }), [rawFrom, rawReturnTo]);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  const status = useAccountStore((s) => s.status);
  const initialized = useAccountStore((s) => s.initialized);
  const justSignedIn = useAccountStore((s) => s.justSignedIn);
  const online = useOnline();

  const [error, setError] = useState<SignInError | null>(redirectError(first(params['signInError'])));
  const [signedInNote, setSignedInNote] = useState(false);

  /**
   * Just signed in: where to? An invite link the learner opened earlier (before onboarding, or signed out) is opened now,
   * once, when the sign-in has no place of its own to go to and the onboarding is done; until then it stays remembered
   * (`pendingInvite.ts`, docs/screens/add-friend.md §2).
   */
  const goAfterSignIn = useCallback(
    async (target: AccountEntry) => {
      // Web: the redirect came back to a plain /account; the restore from onboarding (UX-09) runs on its own entry.
      if (target.from === 'onboarding') {
        if (entry.from !== 'onboarding') router.replace('/account?from=onboarding');
        return;
      }
      const pending = target.returnTo || !onboarded ? null : await pendingInvite.take();
      const dest = destinationAfterSignIn(target, pending);
      if (dest) router.replace(dest as Href);
    },
    [entry.from, onboarded, router],
  );

  const leave = useCallback(() => {
    // The first-lesson offer is a sheet over the screen it opened on: closing it uncovers that screen.
    if (entry.from === 'first-lesson' && router.canGoBack()) {
      router.back();
      return;
    }
    const dest = destinationOnLeave(entry);
    if (dest) router.replace(dest as Href);
    else if (router.canGoBack()) router.back();
    else router.replace('/profile');
  }, [entry, router]);

  // From onboarding this screen replaced it, so Android's back would close the app: it goes back to onboarding instead.
  useEffect(() => {
    if (Platform.OS === 'web' || entry.from !== 'onboarding') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      leave();
      return true;
    });
    return () => sub.remove();
  }, [entry.from, leave]);

  // The one-time offer after the first lesson counts as shown the moment the screen is, even if the app is closed now.
  useEffect(() => {
    if (entry.from === 'first-lesson' && initialized && status !== 'unavailable') void authStorage.markPromptSeen();
  }, [entry.from, initialized, status]);

  // Web: the Google button leaves the page and the redirect comes back to a new URL, so remember where to go next.
  useEffect(() => {
    if (Platform.OS === 'web' && initialized && (status === 'signed-out' || status === 'expired')) rememberAfterSignIn(sessionStore(), entry);
  }, [initialized, status, entry]);

  // Web: the redirect has just delivered a sign-in (the store consumed the handoff in init()).
  useEffect(() => {
    if (!justSignedIn) return;
    useAccountStore.getState().clearJustSignedIn();
    const remembered = takeAfterSignIn(sessionStore());
    setSignedInNote(true);
    announce(g(copy.signInSuccess, gender));
    successHaptic();
    try {
      globalThis.history?.replaceState?.(null, '', '/account'); // drop ?signedIn=1
    } catch {
      /* not a browser */
    }
    void goAfterSignIn(remembered ?? entry);
  }, [justSignedIn, entry, gender, goAfterSignIn]);

  const onGoogleResult = useCallback(
    async (result: GoogleIdTokenResult) => {
      if (!result.ok) {
        // A dismissed dialog is the learner's choice: no message, no toast, only a screen reader announcement.
        if (result.reason === 'cancelled') announce(copy.error.cancelledA11y);
        else if (result.reason === 'unavailable') {
          // Google's own step failed in a way the learner cannot fix (a wrong client or SHA-1, a class R8 removed: 1.9.87 to
          // 1.9.96). Our problem: say so, and report it so it is seen the first time, not ten days later. Google's error code
          // (DEVELOPER_ERROR: a package or SHA-1 no Android client lists) says which.
          reportError('sign-in', { name: 'GoogleUnavailable', message: `requestGoogleIdToken: unavailable (${result.detail ?? 'no detail'})` });
          setError('misconfigured');
        } else setError(result.reason === 'network' ? 'network' : 'google');
        return;
      }
      setError(null);
      const res = await useAccountStore.getState().signInWithIdToken(result.idToken);
      if (!res.ok) {
        if (res.reason === 'misconfigured') {
          reportError('sign-in', { name: 'UnknownClient', message: 'POST /v1/auth/google: unknown_client' });
        }
        setError(
          res.reason === 'network' || res.reason === 'server' || res.reason === 'unverified' || res.reason === 'misconfigured' ? res.reason : 'google',
        );
        return;
      }
      setSignedInNote(true);
      announce(g(copy.signInSuccess, gender));
      successHaptic();
      await goAfterSignIn(entry);
    },
    [entry, gender, goAfterSignIn],
  );

  const retry = useCallback(() => {
    setError(null);
    // Native: ask Google again. Web: Google's own button is on the page, so clearing the message is the retry.
    if (Platform.OS !== 'web') void requestGoogleIdToken(accountConfig).then(onGoogleResult);
  }, [onGoogleResult]);

  if (!initialized) {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="account-loading" />
      </Screen>
    );
  }

  if (status === 'unavailable') {
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="account-unavailable">
          <BackRow onPress={leave} testID="account-back" title={copy.title} />
          <InfoCard body={copy.card.unavailableBody} />
        </View>
      </Screen>
    );
  }

  if (status === 'signed-in') {
    // From onboarding (UX-09): bring the account's progress, then Today, or the rest of onboarding for a new account.
    if (entry.from === 'onboarding') return <RestoreView />;
    return <SignedInView note={signedInNote} onLeave={leave} />;
  }

  return (
    <SignedOutView
      entry={entry}
      expired={status === 'expired'}
      busy={status === 'signing-in'}
      online={online}
      error={error}
      onGoogleResult={onGoogleResult}
      onRetry={retry}
      onLeave={leave}
    />
  );
}

function SignedOutView({
  entry,
  expired,
  busy,
  online,
  error,
  onGoogleResult,
  onRetry,
  onLeave,
}: {
  entry: AccountEntry;
  expired: boolean;
  busy: boolean;
  online: boolean;
  error: SignInError | null;
  onGoogleResult: (r: GoogleIdTokenResult) => void;
  onRetry: () => void;
  onLeave: () => void;
}) {
  const { theme } = useTheme();
  const firstLesson = entry.from === 'first-lesson' && !expired;
  const fromOnboarding = entry.from === 'onboarding' && !expired;
  const errorCard =
    error === 'network' ? (
      <InfoCard testID="account-error" title={copy.error.networkTitle} body={copy.error.networkBody} actionTitle={copy.error.retry} onAction={onRetry} />
    ) : error === 'server' ? (
      <InfoCard testID="account-error" title={copy.error.serverTitle} body={copy.error.serverBody} actionTitle={copy.error.retry} onAction={onRetry} />
    ) : error === 'unverified' ? (
      <InfoCard testID="account-error" body={copy.error.unverified} actionTitle={copy.error.retry} onAction={onRetry} />
    ) : error === 'misconfigured' ? (
      <InfoCard testID="account-error" title={copy.error.serverTitle} body={copy.error.misconfigured} />
    ) : error === 'google' ? (
      <InfoCard testID="account-error" body={copy.error.googleBody} actionTitle={copy.error.retry} onAction={onRetry} />
    ) : null;

  if (firstLesson) {
    return (
      <FirstLessonSheet onLeave={onLeave}>
        {errorCard}
        {!online ? (
          <AppText variant="heSmall" color="textSecondary" testID="account-offline">
            {copy.error.networkBody}
          </AppText>
        ) : null}
        <GoogleSignInButton onResult={onGoogleResult} loading={busy} offline={!online} />
      </FirstLessonSheet>
    );
  }

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }} testID="account-signed-out">
        {firstLesson ? null : <BackRow onPress={onLeave} testID="account-back" />}

        <AccountNotice />

        {firstLesson ? (
          <View style={{ alignItems: 'center', gap: theme.space.s4 }}>
            <Star8 size={96}>
              <Icon name="check" size={48} color="onPrimarySoft" strokeWidth={3} />
            </Star8>
            <AppText variant="heH1" style={{ textAlign: 'center' }} accessibilityRole="header">
              {copy.firstLesson.title}
            </AppText>
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
              {copy.firstLesson.body}
            </AppText>
          </View>
        ) : expired ? (
          <AppText variant="heH1" accessibilityRole="header">
            {copy.card.expiredTitle}
          </AppText>
        ) : fromOnboarding ? (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH1" accessibilityRole="header">
              {copy.onboarding.title}
            </AppText>
            <AppText variant="heBody" color="textSecondary">
              {copy.onboarding.body}
            </AppText>
          </View>
        ) : (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH1" accessibilityRole="header">
              {copy.signedOut.title}
            </AppText>
            <AppText variant="heBody" color="textSecondary">
              {copy.signedOut.body}
            </AppText>
          </View>
        )}

        {expired ? <InfoCard testID="account-expired" body={copy.expired.body} /> : fromOnboarding ? null : <Benefits />}

        {errorCard}

        {!online ? (
          <AppText variant="heSmall" color="textSecondary" testID="account-offline">
            {copy.error.networkBody}
          </AppText>
        ) : null}

        <GoogleSignInButton onResult={onGoogleResult} loading={busy} offline={!online} />

        {firstLesson ? (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
              {copy.firstLesson.skipNote}
            </AppText>
            <Button testID="account-skip" title={copy.firstLesson.skip} variant="ghost" size="lg" fullWidth onPress={onLeave} />
          </View>
        ) : null}

        <View style={{ gap: theme.space.s2 }}>
          <AppText variant="heCaption" color="textSecondary">
            {copy.privacy.line}
          </AppText>
          {privacyPolicyUrl ? (
            <Button title={copy.privacy.link} variant="ghost" size="sm" onPress={() => void Linking.openURL(privacyPolicyUrl)} testID="account-privacy-link" />
          ) : null}
        </View>

        {firstLesson || fromOnboarding ? null : (
          <AppText variant="heSmall" color="textSecondary">
            {copy.optionalNote}
          </AppText>
        )}

        {expired ? <SignOutLink /> : null}
      </View>
    </Screen>
  );
}

/**
 * The one-time offer after the first lesson (the mockup's "הצעה להתחבר"): a calm sheet over the screen below, a title,
 * one paragraph, the Google button and "maybe later". Tapping the dimmed screen is "maybe later" too.
 */
function FirstLessonSheet({ onLeave, children }: { onLeave: () => void; children: ReactNode }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: c.scrim }} testID="account-signed-out">
      <Pressable accessibilityRole="button" accessibilityLabel={copy.firstLesson.skip} importantForAccessibility="no" accessibilityElementsHidden style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }} onPress={onLeave} />
      <SheetRise
        accessibilityViewIsModal
        style={{ backgroundColor: c.surfaceRaised, borderTopLeftRadius: mkRadius(30), borderTopRightRadius: mkRadius(30), paddingHorizontal: mk(16), paddingTop: mk(12), paddingBottom: mk(16) + insets.bottom, gap: mk(10), width: '100%', maxWidth: 560, alignSelf: 'center' }}
      >
        <SheetGrabber />
        <AppText accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: mkLine(26), color: c.text, textAlign: textAlignStart }}>
          {copy.firstLesson.title}
        </AppText>
        <AppText style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(13), lineHeight: mkLine(20), color: c.textSecondary, textAlign: textAlignStart }}>{copy.firstLesson.body}</AppText>
        {children}
        <Pressable testID="account-skip" accessibilityRole="button" onPress={onLeave} hitSlop={8} style={{ minHeight: 44, justifyContent: 'center' }}>
          <AppText style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18), color: c.textSecondary, textAlign: 'center' }}>{copy.firstLesson.skip}</AppText>
        </Pressable>
      </SheetRise>
    </View>
  );
}

/** How many sync runs the restore makes at most: each one pages through the account's history until it is complete. */
const RESTORE_RUNS = 6;

/**
 * Signed in from onboarding (audit UX-09): brings the account's progress before anything else. A learner the account
 * already knows (history or settings) goes to Today with their own path and settings; a new account goes back to
 * onboarding to answer the questions. When the sync fails the learner can retry, or carry on meanwhile (the progress
 * arrives with the next sync, and the device counts as onboarded then).
 */
function RestoreView() {
  const { theme } = useTheme();
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    void (async () => {
      let synced = false;
      for (let i = 0; i < RESTORE_RUNS; i++) {
        const report = await useAppStore.getState().syncNow('manual'); // the learner's own request: it goes through a recent 429's wait too
        if (!report || report.status !== 'ok') break;
        if (report.complete) {
          synced = true;
          break;
        }
      }
      if (!live) return;
      const dest = destinationAfterRestore({ synced, onboarded: useAppStore.getState().prefs.onboarded });
      if (dest) router.replace(dest);
      else setFailed(true);
    })();
    return () => {
      live = false;
    };
  }, [attempt, router]);

  if (failed) {
    return (
      <Screen scroll>
        <View style={{ gap: theme.space.s5 }} testID="account-restore-failed">
          <InfoCard title={copy.onboarding.failedTitle} body={copy.onboarding.failedBody} actionTitle={copy.onboarding.retry} onAction={() => setAttempt((n) => n + 1)} />
          <Button testID="account-restore-skip" title={copy.onboarding.skip} variant="ghost" fullWidth onPress={() => router.replace('/onboarding')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.space.s4 }} testID="account-restoring">
        <ActivityIndicator color={theme.colors.primary} />
        <AppText variant="heBody" color="textSecondary" accessibilityLiveRegion="polite">
          {copy.onboarding.restoring}
        </AppText>
      </View>
    </Screen>
  );
}

/** From the expired state: leave the account for good (back to a plain guest). */
function SignOutLink() {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      testID="account-forget"
      title={copy.signOut.cta}
      variant="ghost"
      size="sm"
      loading={busy}
      onPress={() => {
        setBusy(true);
        void useAccountStore.getState().signOut().finally(() => setBusy(false));
      }}
    />
  );
}

function SignedInView({ note, onLeave }: { note: boolean; onLeave: () => void }) {
  const { theme } = useTheme();
  const router = useRouter();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const prefsName = useAppStore((s) => s.prefs.name);
  const user = useAccountStore((s) => s.user);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  /** "Remove" was refused: not everything reached the account (the modal stays open and says so). */
  const [notSent, setNotSent] = useState<{ unsent: number | null } | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  // The name the learner chose in the app, else the account's; a new account may have none, then the @handle, then "ללא שם".
  const person = { displayName: prefsName?.trim() || user?.displayName || '', handle: user?.handle ?? null };
  const name = personName(person);

  const unsynced = useAppStore((s) => s.unsyncedCount > 0);
  // The warning of "remove from this device" is only true when something has not reached the account yet.
  useEffect(() => {
    if (confirming) void useAppStore.getState().refreshUnsynced();
    else setNotSent(null);
  }, [confirming]);

  const confirmSignOut = async (removeLocal: boolean) => {
    setBusy(true);
    setNotSent(null);
    let result;
    try {
      // The progress stays on this device and the learner carries on as a guest; with `removeLocal` what has not been
      // sent yet is sent first, then this device's progress is removed (the account keeps it). When some of it could
      // not be sent, nothing happens: the learner is still signed in and the modal says why.
      result = await useAccountStore.getState().signOut({ removeLocal });
    } catch (e) {
      if (mounted.current) {
        setBusy(false);
        setConfirming(false);
      }
      throw e;
    }
    if (!result.ok) {
      if (mounted.current) {
        setBusy(false);
        setNotSent({ unsent: result.unsent });
      }
      return;
    }
    if (mounted.current) {
      setBusy(false);
      setConfirming(false);
    }
    onLeave();
  };

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }} testID="account-signed-in">
        <BackRow onPress={onLeave} testID="account-back" title={copy.title} />

        {note ? (
          <InfoCard testID="account-success" icon="checkCircle" body={g(copy.signInSuccess, gender)} />
        ) : null}

        <AccountNotice />

        <Card variant="raised" testID="account-card">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s5 }}>
            <PersonAvatar name={personInitialSource(person)} userId={user?.id ?? ''} size="lg" photoUrl={user?.avatarUrl} showPhoto />
            <View style={{ flex: 1 }}>
              <AppText variant="heH3" testID="account-name">
                {name}
              </AppText>
              {user?.email ? (
                <AppText variant="heSmall" color="textSecondary" testID="account-email" accessibilityLabel={`${copy.emailLabel}: ${user.email}`}>
                  {ltr(user.email)}
                </AppText>
              ) : null}
            </View>
          </View>
        </Card>

        <SyncCard />

        <FriendsSettingsLink />

        <Button testID="account-signout" title={copy.signOut.cta} variant="secondary" fullWidth onPress={() => setConfirming(true)} />

        <Pressable
          testID="account-delete"
          accessibilityRole="button"
          onPress={() => router.push('/account/remove')}
          style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}
        >
          <AccountIcon name="trash" size={20} color="error" />
          <AppText variant="heBodyStrong" color="error" style={{ flex: 1 }}>
            {copy.delete.entry}
          </AppText>
          <Icon name="chevron" size={20} color="error" />
        </Pressable>
      </View>

      <SignOutModal visible={confirming} busy={busy} unsynced={unsynced} notSent={notSent} onCancel={() => setConfirming(false)} onConfirm={(removeLocal) => void confirmSignOut(removeLocal)} />
    </Screen>
  );
}
