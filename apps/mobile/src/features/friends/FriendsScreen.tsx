import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Button, Card, Screen, fonts, mk, useTheme } from '@/ui';
import { rowFromRight, startMargin, textAlignStart } from '@/features/lesson/components/layout';

import { PersonAvatar } from '../account/PersonAvatar';

import { pendingInviteRoute } from '../account/pendingInvite';
import { pendingInvite } from '../account/runtime';
import { useOnline } from '../account/useOnline';
import { agoHe } from './ago';
import { copy, followersLabel } from './copy';
import { personInitialSource, personName } from './display';
import { IncomingNudge } from './IncomingNudge';
import { announce, hapticLight } from './feedback';
import { FollowersSheet } from './FollowersSheet';
import { FriendListRow } from './FriendListRow';
import { FriendsIcon } from './FriendsIcon';
import { useCourseView, useFriendsAccess, useNow, useToday } from './hooks';
import { NudgeSheet } from './NudgeSheet';
import { nudgeState } from './nudgeRules';
import { FriendsSkeleton, IconButton, RetryButton, StatePanel } from './parts';
import { RequestsCard } from './RequestsCard';
import { useFriendsStore } from './runtime';
import { useInviteShare } from './share';
import { SignInPrompt } from './SignInPrompt';
import { showToast, ToastHost } from './toast';

/**
 * The Friends tab (docs/screens/friends.md): the people the account follows, most recently active first (never by XP),
 * incoming requests, the followers count. Signed out it is the sign-in call to action and makes no request.
 */
export function FriendsScreen() {
  const { mode, userId } = useFriendsAccess();
  if (mode === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="friends-loading" />
      </Screen>
    );
  }
  if (mode !== 'signed-in' || !userId) {
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="friends-screen">
          <AppText variant="heH1" accessibilityRole="header">
            {copy.title}
          </AppText>
          <SignInPrompt mode={mode === 'unavailable' ? 'unavailable' : mode === 'expired' ? 'expired' : 'signed-out'} returnTo="/(tabs)/friends" />
        </View>
      </Screen>
    );
  }
  return <SignedInFriends userId={userId} />;
}

function SignedInFriends({ userId }: { userId: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const online = useOnline();
  const view = useCourseView();
  const today = useToday();
  const now = useNow();
  const { share, busy: sharing } = useInviteShare();

  const status = useFriendsStore((s) => s.status);
  const following = useFriendsStore((s) => s.following);
  const requests = useFriendsStore((s) => s.requests);
  const followersCount = useFriendsStore((s) => s.followersCount);
  const lastFetchedAt = useFriendsStore((s) => s.lastFetchedAt);
  const offlineFlag = useFriendsStore((s) => s.offline);
  const refreshFailed = useFriendsStore((s) => s.refreshFailed);
  const error = useFriendsStore((s) => s.error);

  const [pulling, setPulling] = useState(false);
  const [followersOpen, setFollowersOpen] = useState(false);
  const [requestsOpen, setRequestsOpen] = useState(false);
  const nudgedToday = useFriendsStore((s) => s.nudgedToday);
  const [nudging, setNudging] = useState<{ id: string; name: string } | null>(null);

  const hasData = lastFetchedAt !== null;
  const offline = offlineFlag || !online;
  const actionsDisabled = offline;

  // An invite link that was opened before the learner could use it (not onboarded, or signed out) is opened now, once:
  // this screen only exists for a signed-in learner (docs/screens/add-friend.md §2). Until onboarding is done it waits.
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  useEffect(() => {
    let live = true;
    void pendingInvite.peek().then(async (code) => {
      const route = pendingInviteRoute({ code, onboarded, status: 'signed-in', initialized: true });
      if (!live || !route) return;
      await pendingInvite.clearIf(code);
      router.push(route as Href);
    });
    return () => {
      live = false;
    };
  }, [onboarded, router]);

  // Enter: read the offline copy (no request), then refresh when it is old (at most every 5 minutes on its own).
  useEffect(() => {
    void useFriendsStore
      .getState()
      .enter(userId)
      .then(() => useFriendsStore.getState().refresh());
  }, [userId]);

  // Every time the tab comes into view, and when the app returns to the foreground.
  useFocusEffect(
    useCallback(() => {
      void useFriendsStore.getState().refresh();
    }, []),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void useFriendsStore.getState().refresh();
    });
    return () => sub.remove();
  }, []);

  // The network came back: one forced refresh.
  const wasOnline = useRef(online);
  useEffect(() => {
    if (online && !wasOnline.current) void useFriendsStore.getState().refresh({ force: true });
    wasOnline.current = online;
  }, [online]);

  const onRefresh = async () => {
    hapticLight();
    setPulling(true);
    await useFriendsStore.getState().refresh({ force: true });
    setPulling(false);
  };

  const approve = async (row: { id: string; displayName: string }) => {
    hapticLight();
    const res = await useFriendsStore.getState().approve(row.id);
    if (res.ok) announce(copy.requests.approved);
    else showToast(copy.actionError, 'error');
  };
  const decline = async (row: { id: string; displayName: string }) => {
    hapticLight();
    const res = await useFriendsStore.getState().decline(row.id);
    if (res.ok) announce(copy.requests.declined);
    else showToast(copy.actionError, 'error');
  };

  const showSkeleton = !hasData && (status === 'idle' || status === 'loading');
  const showError = !hasData && status === 'error';
  const empty = hasData && following.length === 0;

  return (
    <View style={{ flex: 1 }} testID="friends-screen">
      <Screen
        scroll
        scrollProps={{ refreshControl: <RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />, keyboardShouldPersistTaps: 'handled' }}
      >
        <View style={{ gap: mk(8) }}>
          {/* The mockup's `.ptitle`: the big title at the start, add-a-friend and settings as quiet icons at the end. */}
          <View style={{ flexDirection: rowFromRight, alignItems: 'flex-end', justifyContent: 'space-between', paddingBottom: mk(2) }}>
            <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(28), lineHeight: mkLine(36), letterSpacing: -0.03 * mk(28), color: c.text }}>
              {copy.title}
            </Text>
            <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(2) }}>
              <IconButton testID="friends-add" label={copy.addA11y} onPress={() => router.push('/friends/add')}>
                <FriendsIcon name="userPlus" size={mk(22)} color="textSecondary" />
              </IconButton>
              <IconButton testID="friends-settings" label={copy.settingsA11y} onPress={() => router.push('/friends/settings')}>
                <FriendsIcon name="settings" size={mk(22)} color="textSecondary" />
              </IconButton>
            </View>
          </View>

          {hasData && offline ? (
            <Card variant="soft" accessibilityLiveRegion="polite" testID="friends-offline-banner" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
              <FriendsIcon name="cloudOff" size={20} color="textSecondary" />
              <AppText variant="heSmall" color="textSecondary" style={{ flex: 1 }}>
                {copy.offlineBanner(agoHe(lastFetchedAt, now))}
              </AppText>
            </Card>
          ) : null}
          {hasData && !offline && refreshFailed ? (
            <AppText variant="heSmall" color="textSecondary" testID="friends-refresh-failed" accessibilityLiveRegion="polite">
              {copy.refreshFailed}
            </AppText>
          ) : null}

          <IncomingNudge />

          {requests.length > 0 ? (
            // The mockup's `.freq`: the requesters' faces overlapping, "2 בקשות חברות", and "לראות" opens them in place.
            <Pressable
              testID="friends-requests-row"
              accessibilityRole="button"
              accessibilityState={{ expanded: requestsOpen }}
              onPress={() => setRequestsOpen((v) => !v)}
              style={({ pressed }) => ({ flexDirection: rowFromRight, alignItems: 'center', gap: mk(10), borderRadius: mkRadius(18), borderWidth: 1, borderColor: c.border, paddingVertical: mk(8), paddingHorizontal: mk(12), opacity: pressed ? 0.75 : 1 })}
            >
              <View style={{ flexDirection: rowFromRight }}>
                {requests.slice(0, 3).map((r, i) => (
                  <View key={r.id} style={{ [startMargin]: i === 0 ? 0 : -mk(8), borderRadius: mkRadius(16), borderWidth: 2, borderColor: c.bg }}>
                    <PersonAvatar name={personInitialSource(r)} userId={r.id} size="xs" />
                  </View>
                ))}
              </View>
              <Text style={{ flex: 1, fontFamily: fonts.fontUi[700], fontSize: mkFont(13), lineHeight: mkLine(18), color: c.text, textAlign: textAlignStart }}>
                {requests.length === 1 ? 'בקשת חברות אחת' : `${requests.length} בקשות חברות`}
              </Text>
              <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.textSecondary }}>{requestsOpen ? 'סגירה' : 'לראות ‹'}</Text>
            </Pressable>
          ) : null}

          {requests.length > 0 && requestsOpen ? <RequestsCard requests={requests} disabled={actionsDisabled} onApprove={(r) => void approve(r)} onDecline={(r) => void decline(r)} /> : null}

          {showSkeleton ? <FriendsSkeleton /> : null}

          {showError ? (
            error === 'offline' ? (
              <StatePanel icon="cloud" testID="friends-offline-empty" title={copy.offlineEmptyTitle} body={copy.offlineEmptyBody}>
                <RetryButton testID="friends-retry" title={copy.retry} onPress={() => void useFriendsStore.getState().refresh({ force: true })} />
              </StatePanel>
            ) : (
              <StatePanel testID="friends-error" title={copy.errorTitle}>
                <RetryButton testID="friends-retry" title={copy.retry} onPress={() => void useFriendsStore.getState().refresh({ force: true })} />
              </StatePanel>
            )
          ) : null}

          {empty ? (
            <StatePanel testID="friends-empty" title={copy.empty.title} body={copy.empty.body}>
              <View style={{ alignSelf: 'stretch', gap: theme.space.s4 }}>
                <Button testID="friends-empty-invite" title={copy.empty.invite} size="lg" fullWidth loading={sharing} onPress={() => void share()} />
                <Button testID="friends-empty-add" title={copy.empty.add} variant="secondary" size="lg" fullWidth onPress={() => router.push('/friends/add')} />
              </View>
            </StatePanel>
          ) : null}

          {following.length > 0 || (hasData && followersCount > 0) ? (
            // The mockup's `.wsec` "השבוע", the followers count at its other end.
            <View style={{ flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', paddingTop: mk(10) }}>
              <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(11.5), lineHeight: mkLine(16), color: c.textTertiary }}>השבוע</Text>
              {hasData && followersCount > 0 ? (
                <Pressable testID="friends-followers" accessibilityRole="button" accessibilityLabel={followersLabel(followersCount)} onPress={() => setFollowersOpen(true)} hitSlop={10}>
                  <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.textSecondary }}>{`${followersLabel(followersCount)} ‹`}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {following.length > 0 ? (
            // The mockup's rows: edge to edge, a hairline under each, no card around them.
            <View style={{ marginHorizontal: -theme.space.gutter, marginTop: -mk(4) }} testID="friends-list">
              {following.map((row) => (
                <FriendListRow
                  key={row.id}
                  row={row}
                  today={today}
                  view={view}
                  onPress={() => {
                    hapticLight();
                    router.push(`/friend/${row.id}`);
                  }}
                  nudge={{ state: nudgeState(row, today, nudgedToday), onPress: () => setNudging({ id: row.id, name: personName(row) }) }}
                />
              ))}
            </View>
          ) : null}

          {hasData && !empty ? (
            <Pressable
              testID="friends-invite"
              accessibilityRole="button"
              onPress={() => void share()}
              disabled={sharing}
              hitSlop={8}
              style={({ pressed }) => ({ flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'center', gap: mk(6), marginTop: mk(12), opacity: pressed || sharing ? 0.6 : 1 })}
            >
              <FriendsIcon name="link" size={mk(18)} color="textSecondary" />
              <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18), color: c.textSecondary }}>הזמנת חבר בקישור</Text>
            </Pressable>
          ) : null}
        </View>
      </Screen>
      <FollowersSheet visible={followersOpen} onClose={() => setFollowersOpen(false)} disabled={actionsDisabled} />
      <NudgeSheet visible={nudging !== null} userId={nudging?.id ?? ''} name={nudging?.name ?? ''} onClose={() => setNudging(null)} />
      <ToastHost />
    </View>
  );
}
