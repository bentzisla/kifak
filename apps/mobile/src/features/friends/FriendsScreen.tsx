import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, RefreshControl, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, Card, Icon, Screen, useTheme } from '@/ui';

import { pendingInviteRoute } from '../account/pendingInvite';
import { pendingInvite } from '../account/runtime';
import { useOnline } from '../account/useOnline';
import { agoHe } from './ago';
import { copy, followersLabel } from './copy';
import { personName } from './display';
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
        <View style={{ gap: theme.space.s4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
            <AppText variant="heH1" accessibilityRole="header" style={{ flex: 1 }}>
              {copy.title}
            </AppText>
            <IconButton testID="friends-settings" label={copy.settingsA11y} onPress={() => router.push('/friends/settings')}>
              <FriendsIcon name="settings" size={24} color="textSecondary" />
            </IconButton>
            <IconButton testID="friends-add" label={copy.addA11y} onPress={() => router.push('/friends/add')}>
              <FriendsIcon name="userPlus" size={24} color="primary" />
            </IconButton>
          </View>

          {hasData ? (
            <AppText variant="heCaption" color="textTertiary" testID="friends-updated">
              {copy.updated(agoHe(lastFetchedAt, now))}
            </AppText>
          ) : null}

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

          {hasData ? (
            followersCount > 0 ? (
              <Pressable
                testID="friends-followers"
                accessibilityRole="button"
                accessibilityLabel={followersLabel(followersCount)}
                onPress={() => setFollowersOpen(true)}
                style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}
              >
                <FriendsIcon name="friends" size={20} color="textSecondary" />
                <AppText variant="heBodyStrong" style={{ flex: 1 }}>
                  {followersLabel(followersCount)}
                </AppText>
                <Icon name="chevron" size={20} color="textTertiary" />
              </Pressable>
            ) : null
          ) : null}

          {requests.length > 0 ? <RequestsCard requests={requests} disabled={actionsDisabled} onApprove={(r) => void approve(r)} onDecline={(r) => void decline(r)} /> : null}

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

          {following.length > 0 ? (
            // One card of rows with hairlines between them instead of a card per person (R8).
            <Card variant="flat" style={{ paddingHorizontal: 0, paddingVertical: 0, gap: 0, overflow: 'hidden' }} testID="friends-list">
              {following.map((row, i) => (
                <View key={row.id}>
                  {i > 0 ? <View style={{ height: 1, backgroundColor: theme.colors.border, marginHorizontal: theme.space.s5 }} /> : null}
                  <FriendListRow
                    row={row}
                    today={today}
                    view={view}
                    onPress={() => { hapticLight(); router.push(`/friend/${row.id}`); }}
                    nudge={{ state: nudgeState(row, today, nudgedToday), onPress: () => setNudging({ id: row.id, name: personName(row) }) }}
                  />
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      </Screen>
      <FollowersSheet visible={followersOpen} onClose={() => setFollowersOpen(false)} disabled={actionsDisabled} />
      <NudgeSheet visible={nudging !== null} userId={nudging?.id ?? ''} name={nudging?.name ?? ''} onClose={() => setNudging(null)} />
      <ToastHost />
    </View>
  );
}
