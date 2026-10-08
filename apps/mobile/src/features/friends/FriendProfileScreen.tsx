import { USER_ID_PATTERN, type FullSummary, type ReportReason, type UserSummary } from '@app/sync-protocol';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen, useTheme } from '@/ui';
import { Choice } from '@/features/onboarding/Choice';

import { BackRow } from '../account/AccountParts';
import { ActivityChart } from './ActivityChart';
import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { agoHe } from './ago';
import { actionErrorText, copy, lastActiveLabel, lessonsLabel } from './copy';
import {
  activityDays,
  friendLevel,
  friendStreakNow,
  friendWeek,
  groupDigits,
  hasPersonName,
  lastActiveKind,
  personInitialSource,
  personName,
  recentDayBars,
  unitInfoOf,
} from './display';
import type { FailureKind } from './errors';
import { hapticLight, hapticSuccess } from './feedback';
import { FriendsIcon } from './FriendsIcon';
import { HandleSheet } from './HandleSheet';
import { useCourseView, useFriendsAccess, useFriendsSession, useHandleGate, useNow, useToday } from './hooks';
import { LevelScale, levelText } from './LevelScale';
import { NudgeButton } from './NudgeButton';
import { nudgeCopy } from './nudgeCopy';
import { nudgeState } from './nudgeRules';
import { NudgeSheet } from './NudgeSheet';
import { Chip, ConfirmBody, IconButton, Overlay, RetryButton, SheetRow, SkeletonBlock, StatePanel } from './parts';
import { useFriendsStore } from './runtime';
import { SignInPrompt } from './SignInPrompt';
import { showToast, ToastHost } from './toast';
import { WeekDots } from './WeekDots';

const first = (v: unknown): string => (Array.isArray(v) ? String(v[0] ?? '') : typeof v === 'string' ? v : '');

type OverlayKind = null | 'more' | 'unfollow' | 'block' | 'removeFollower' | 'report';

/** /friend/[userId] (docs/screens/friend-profile.md): one person's streak, week, level and unit, and the follow actions. */
export function FriendProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const userId = first(params['userId']);
  const { mode, userId: viewerId } = useFriendsAccess();
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/friends');
  }, [router]);

  if (mode === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="friend-loading" />
      </Screen>
    );
  }
  if (mode !== 'signed-in' || !viewerId) {
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="friend-screen">
          <BackRow onPress={back} testID="friend-back" />
          <SignInPrompt mode={mode === 'unavailable' ? 'unavailable' : mode === 'expired' ? 'expired' : 'signed-out'} body={copy.profile.signedOutBody} />
        </View>
      </Screen>
    );
  }
  return <Profile viewerId={viewerId} userId={userId} onBack={back} />;
}

function Stat({ value, label, icon }: { value: string; label: string; icon?: ReactNode }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }} accessible accessibilityLabel={`${value} ${label}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {icon}
        <AppText variant="heH2" style={{ fontVariant: ['tabular-nums'] }}>
          {value}
        </AppText>
      </View>
      <AppText variant="heSmall" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
}

function Profile({ viewerId, userId, onBack }: { viewerId: string; userId: string; onBack: () => void }) {
  const { theme } = useTheme();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const view = useCourseView();
  const today = useToday();
  const now = useNow();
  const { actionsDisabled } = useFriendsSession(viewerId);
  const handleGate = useHandleGate();

  const entry = useFriendsStore((s) => s.summaries[userId]);
  const followers = useFriendsStore((s) => s.followers);
  const data: UserSummary | undefined = entry?.data;
  // Nudges (ADR 0010): "mutual" is only known from the list row, so the list is read (a cached or fresh one) on entering.
  const listRow = useFriendsStore((s) => s.following.find((r) => r.id === userId));
  const nudgedToday = useFriendsStore((s) => s.nudgedToday);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  useEffect(() => {
    void useFriendsStore.getState().enter(viewerId).then(() => useFriendsStore.getState().refresh());
  }, [viewerId]);

  const validId = USER_ID_PATTERN.test(userId);
  const [loading, setLoading] = useState(validId);
  const [failure, setFailure] = useState<FailureKind | null>(null);
  const [stale, setStale] = useState<FailureKind | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [notFound, setNotFound] = useState(!validId);
  const [overlay, setOverlay] = useState<OverlayKind>(null);
  const [busy, setBusy] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const lastName = useRef('');
  if (data) lastName.current = personName(data);
  const name = data ? personName(data) : lastName.current;

  const load = useCallback(
    async (force: boolean) => {
      if (!validId) return;
      const store = useFriendsStore.getState();
      await store.enter(viewerId);
      const res = await store.loadSummary(userId, { force });
      if (res.ok) {
        setStale(res.stale);
        setFailure(null);
        setNotFound(false);
        setBlocked(false);
        if (res.data.relation === 'self') routerRef.current.replace('/(tabs)/profile');
      } else if (res.reason === 'not_found') {
        // A person who blocked the learner looks exactly like one who does not exist; one the learner blocked is on their list.
        let list = useFriendsStore.getState().blocked;
        if (!list) {
          const loaded = await store.loadBlocked();
          list = loaded.ok ? loaded.value : null;
        }
        if (list?.some((p) => p.id === userId)) setBlocked(true);
        else setNotFound(true);
      } else {
        setFailure(res.reason);
      }
      setLoading(false);
    },
    [validId, viewerId, userId],
  );

  useEffect(() => {
    if (userId === viewerId) {
      routerRef.current.replace('/(tabs)/profile');
      return;
    }
    void load(false);
  }, [load, userId, viewerId]);

  // The actions sheet needs to know whether this person follows the learner (the summary only says so for a non-mutual follow).
  useEffect(() => {
    if (overlay === 'more' && followers === null && !actionsDisabled) void useFriendsStore.getState().loadFollowers();
  }, [overlay, followers, actionsDisabled]);

  const onRefresh = async () => {
    hapticLight();
    setPulling(true);
    await load(true);
    setPulling(false);
  };

  const fail = (res: { reason: FailureKind }) => {
    const text = actionErrorText(res.reason);
    if (text) showToast(text, 'error');
  };

  const follow = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().followFlow(userId, handleGate.ask);
    setBusy(false);
    if (!res.ok) return fail(res);
    hapticSuccess();
    showToast(res.value === 'following' ? copy.profile.followDone(name) : copy.profile.followRequested(name), 'success');
    if (res.value === 'following') void load(true);
  };

  const cancelRequest = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().unfollow(userId);
    setBusy(false);
    if (!res.ok) return fail(res);
    hapticLight();
    showToast(copy.profile.requestCancelled, 'info');
  };

  const confirmUnfollow = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().unfollow(userId);
    setBusy(false);
    if (!res.ok) return fail(res);
    hapticLight();
    setOverlay(null);
  };

  const confirmBlock = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().block(userId, data ? { displayName: data.displayName, handle: data.handle } : undefined);
    setBusy(false);
    if (!res.ok) return fail(res);
    setOverlay(null);
    setBlocked(true);
    showToast(copy.profile.blockDone, 'success');
  };

  const unblock = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().unblock(userId);
    setBusy(false);
    if (!res.ok) return fail(res);
    showToast(copy.profile.unblocked, 'success');
    setBlocked(false);
    setLoading(true);
    void load(true);
  };

  const confirmRemoveFollower = async () => {
    setBusy(true);
    const res = await useFriendsStore.getState().removeFollower(userId);
    setBusy(false);
    if (!res.ok) return fail(res);
    setOverlay(null);
    showToast(copy.followers.removed, 'success');
  };

  const sendReport = async () => {
    if (!reason) return;
    setBusy(true);
    const res = await useFriendsStore.getState().report(userId, reason);
    setBusy(false);
    if (!res.ok) return fail(res);
    setOverlay(null);
    showToast(copy.profile.reportSent, 'success');
  };

  const isFollower = data?.relation === 'follows_you' || (followers?.some((p) => p.id === userId) ?? false);
  const showMore = !!data && !blocked && !notFound;
  const full: FullSummary | null = data && !data.locked ? data : null;

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <BackRow onPress={onBack} testID="friend-back" />
      {showMore ? (
        <IconButton testID="friend-more" label={copy.profile.moreA11y} onPress={() => { setReason(null); setOverlay('more'); }}>
          <FriendsIcon name="more" size={24} />
        </IconButton>
      ) : null}
    </View>
  );

  let body: ReactNode;
  if (notFound) {
    body = (
      <StatePanel testID="friend-not-found" title={copy.profile.notFoundTitle} body={copy.profile.notFoundBody}>
        <RetryButton title={copy.back} onPress={onBack} testID="friend-notfound-back" />
      </StatePanel>
    );
  } else if (blocked) {
    body = (
      <View style={{ gap: theme.space.s5 }} testID="friend-blocked">
        {name ? (
          <AppText variant="heH1" accessibilityRole="header">
            {name}
          </AppText>
        ) : null}
        <Card variant="soft" style={{ gap: theme.space.s3 }}>
          <AppText variant="heH3">{copy.profile.blockedTitle}</AppText>
          <AppText variant="heBody" color="textSecondary">
            {copy.profile.blockedBody}
          </AppText>
        </Card>
        <Button testID="friend-unblock" title={copy.profile.unblock} variant="secondary" size="lg" fullWidth loading={busy} disabled={actionsDisabled} onPress={() => void unblock()} />
        {actionsDisabled ? <AppText variant="heSmall" color="textSecondary">{copy.offlineActions}</AppText> : null}
      </View>
    );
  } else if (!data && loading) {
    body = (
      <View style={{ gap: theme.space.s5, alignItems: 'center' }} testID="friend-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SkeletonBlock width={120} height={120} round />
        <SkeletonBlock width="50%" height={26} />
        <SkeletonBlock height={120} />
        <SkeletonBlock height={160} />
      </View>
    );
  } else if (!data) {
    body = (
      <StatePanel icon={failure === 'offline' ? 'cloud' : 'friends'} testID="friend-error" title={failure === 'offline' ? copy.offlineEmptyTitle : copy.errorTitle} body={failure === 'offline' ? copy.offlineEmptyBody : undefined}>
        <RetryButton title={copy.retry} testID="friend-retry" onPress={() => { setLoading(true); void load(true); }} />
      </StatePanel>
    );
  } else {
    const relation = data.relation;
    const week = full ? friendWeek(full, today) : null;
    const streak = full ? friendStreakNow(full, today) : 0;
    const level = full ? friendLevel(full.completedLessons, view.sections) : null;
    const unit = full ? unitInfoOf(full.currentStepId, view.index) : null;
    const lastActive = full ? lastActiveLabel(lastActiveKind(full, today)) : '';
    // The 7- and 30-day chart needs the server's list; an older server sends none and the profile keeps the week dots and the note.
    const week7 = full ? activityDays(full, today, 7) : null;
    const month30 = full ? activityDays(full, today, 30) : null;
    // The 7-day row is bars of XP and sessions when the server sent `recentDays` (ADR 0010), else the squares.
    const dayBars = full ? recentDayBars(full.recentDays, full.lastActiveDay, today) : null;
    const followsMe = relation === 'follows_you';
    // The friend's latest day of activity: the fresher of the profile and the list row.
    const latestDay = [full?.lastActiveDay, listRow?.lastActiveDay].filter((d): d is string => typeof d === 'string').sort().pop() ?? null;
    const nudge = nudgeState(listRow ? { id: userId, mutual: listRow.mutual, lastActiveDay: latestDay } : null, today, nudgedToday);
    const showPhoto = !!full && relation !== 'none';

    let button: ReactNode = null;
    if (relation === 'following') {
      button = <Button testID="friend-follow" title={copy.profile.following} variant="secondary" size="lg" fullWidth loading={busy} disabled={actionsDisabled} accessibilityLabel={copy.profile.followingA11y(name)} onPress={() => setOverlay('unfollow')} />;
    } else if (relation === 'requested') {
      button = (
        <View style={{ gap: theme.space.s2 }}>
          <Button testID="friend-follow" title={copy.profile.requested} variant="secondary" size="lg" fullWidth loading={busy} disabled={actionsDisabled} accessibilityLabel={copy.profile.requestedA11y} onPress={() => void cancelRequest()} />
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {copy.profile.requestedHint}
          </AppText>
        </View>
      );
    } else if (relation !== 'self') {
      button = <Button testID="friend-follow" title={data.private ? copy.profile.followPrivate : copy.profile.follow} size="lg" fullWidth loading={busy} disabled={actionsDisabled} accessibilityLabel={copy.profile.followA11y(name)} onPress={() => void follow()} />;
    }

    body = (
      <View style={{ gap: theme.space.s5 }}>
        <View style={{ alignItems: 'center', gap: theme.space.s3 }}>
          <PersonAvatar name={personInitialSource(data)} userId={data.id} size="xl" photoUrl={full?.avatarUrl} showPhoto={showPhoto} />
          <AppText variant="heH1" accessibilityRole="header" style={{ textAlign: 'center' }} testID="friend-name">
            {name}
          </AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.s3 }}>
            {data.handle && hasPersonName(data) ? (
              <AppText variant="heSmall" color="textSecondary" testID="friend-handle">
                {ltr(`@${data.handle}`)}
              </AppText>
            ) : null}
            {followsMe ? <Chip label={copy.profile.followsMe} testID="friend-follows-me" /> : null}
          </View>
        </View>

        {button}
        {actionsDisabled && button ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="friend-offline-actions">
            {copy.offlineActions}
          </AppText>
        ) : null}

        {nudge === 'can' || nudge === 'sent' ? (
          <View style={{ alignItems: 'center' }}>
            <NudgeButton userId={userId} state={nudge} name={name} onPress={() => setNudgeOpen(true)} />
          </View>
        ) : null}
        {nudge === 'studied' ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="friend-studied-today">
            {nudgeCopy.studiedToday}
          </AppText>
        ) : null}

        {full && week && level ? (
          <>
            <Card variant="raised" style={{ gap: theme.space.s5 }} testID="friend-stats">
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.s5 }}>
                <Stat value={String(streak)} label={copy.profile.statStreak} icon={<Icon name="flame" size={22} color={streak > 0 ? 'streak' : 'textTertiary'} />} />
                <Stat value={String(full.streakLongest)} label={copy.profile.statLongest} />
                <Stat value={String(week.strengthened)} label={copy.profile.statStrengthened} />
              </View>
              <View style={{ gap: theme.space.s3 }}>
                <AppText variant="heCaption" color="textSecondary">
                  {copy.profile.weekTitle}
                </AppText>
                <WeekDots week={week} labels testID="friend-week" />
              </View>
              <AppText variant="heCaption" color="textTertiary" testID="friend-xp">
                {copy.profile.statXp(groupDigits(full.totalXp))}
              </AppText>
            </Card>

            <Card variant="flat" style={{ gap: theme.space.s4 }} testID="friend-level">
              <AppText variant="heCaption" color="textSecondary">
                {copy.profile.levelTitle}
              </AppText>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.space.s3, flexWrap: 'wrap' }}>
                <AppText variant="heH2" color="primary" testID="friend-level-current">
                  {levelText(level.level)}
                </AppText>
                {level.nextLevel ? (
                  <AppText variant="heSmall" color="textSecondary">
                    {copy.profile.levelToTarget(`${Math.round(level.fractionToNext * 100)}%`, levelText(level.nextLevel))}
                  </AppText>
                ) : null}
              </View>
              <LevelScale level={level.level} position={level.position} />
              {full.currentStepId === null || unit ? (
                <AppText variant="heSmall" color="textSecondary">
                  {copy.profile.unitCurrent(unit)}
                </AppText>
              ) : null}
              <AppText variant="heSmall" color="textSecondary">
                {lessonsLabel(full.completedLessons)}
              </AppText>
              <AppText variant="heCaption" color="textTertiary">
                {lastActive}
              </AppText>
            </Card>

            {week7 && month30 ? (
              <ActivityChart week={week7} month={month30} bars={dayBars} />
            ) : (
              <AppText variant="heCaption" color="textTertiary" testID="friend-activity-note">
                {copy.profile.activityNote}
              </AppText>
            )}
          </>
        ) : (
          <Card variant="soft" style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.s4 }} testID="friend-locked">
            <View style={{ paddingTop: 2 }}>
              <Icon name="lock" size={22} color="textSecondary" />
            </View>
            <View style={{ flex: 1, gap: theme.space.s2 }}>
              {data.private ? <AppText variant="heH3">{copy.profile.privateTitle}</AppText> : null}
              <AppText variant="heBody" color="textSecondary">
                {data.private ? copy.profile.privateBody : copy.profile.lockedPublic}
              </AppText>
            </View>
          </Card>
        )}

        {entry && entry.fetchedAt > 0 ? (
          <AppText variant="heCaption" color="textTertiary" testID="friend-updated">
            {stale === 'offline' ? copy.offlineBanner(agoHe(entry.fetchedAt, now)) : copy.updated(agoHe(entry.fetchedAt, now))}
          </AppText>
        ) : null}
        {stale && stale !== 'offline' ? (
          <AppText variant="heSmall" color="textSecondary" accessibilityLiveRegion="polite">
            {copy.refreshFailed}
          </AppText>
        ) : null}
      </View>
    );
  }

  const dismissable = !busy && overlay !== 'block' && !(overlay === 'unfollow' && data?.private);
  const sheetOverlay = overlay === 'more' || overlay === 'report';

  return (
    <View style={{ flex: 1 }} testID="friend-screen">
      <Screen scroll scrollProps={{ refreshControl: <RefreshControl refreshing={pulling} onRefresh={() => void onRefresh()} />, keyboardShouldPersistTaps: 'handled' }}>
        <View style={{ gap: theme.space.s4 }}>
          {header}
          {body}
        </View>
      </Screen>

      <Overlay visible={overlay !== null} placement={sheetOverlay ? 'bottom' : 'center'} onClose={() => setOverlay(null)} dismissable={dismissable} scroll={overlay === 'report'} testID="friend-overlay">
        {overlay === 'more' ? (
          <>
            {isFollower ? <SheetRow testID="friend-more-remove" label={copy.profile.moreRemove} disabled={actionsDisabled} onPress={() => setOverlay('removeFollower')} /> : null}
            <SheetRow testID="friend-more-block" label={copy.profile.moreBlock} danger disabled={actionsDisabled} icon={<FriendsIcon name="ban" size={22} color="error" />} onPress={() => setOverlay('block')} />
            <SheetRow testID="friend-more-report" label={copy.profile.moreReport} disabled={actionsDisabled} icon={<Icon name="flag" size={22} />} onPress={() => setOverlay('report')} />
            {actionsDisabled ? <AppText variant="heSmall" color="textSecondary">{copy.offlineActions}</AppText> : null}
          </>
        ) : null}
        {overlay === 'unfollow' ? (
          <ConfirmBody
            testID="friend-unfollow"
            title={copy.profile.unfollowTitle(name)}
            body={data?.private ? copy.profile.unfollowBodyPrivate : copy.profile.unfollowBodyPublic(name)}
            confirmLabel={copy.profile.unfollowConfirm}
            cancelLabel={copy.profile.cancel}
            busy={busy}
            onConfirm={() => void confirmUnfollow()}
            onCancel={() => setOverlay(null)}
          />
        ) : null}
        {overlay === 'block' ? (
          <ConfirmBody
            testID="friend-block"
            title={copy.profile.blockTitle(name)}
            body={copy.profile.blockBody(name)}
            confirmLabel={copy.profile.blockConfirm}
            cancelLabel={copy.profile.cancel}
            danger
            busy={busy}
            onConfirm={() => void confirmBlock()}
            onCancel={() => setOverlay(null)}
          />
        ) : null}
        {overlay === 'removeFollower' ? (
          <ConfirmBody
            testID="friend-remove-follower"
            title={copy.followers.removeTitle(name)}
            body={copy.followers.removeBody(name)}
            confirmLabel={copy.followers.removeConfirm}
            cancelLabel={copy.followers.cancel}
            danger
            busy={busy}
            onConfirm={() => void confirmRemoveFollower()}
            onCancel={() => setOverlay(null)}
          />
        ) : null}
        {overlay === 'report' ? (
          <>
            <AppText variant="heH3" accessibilityRole="header">
              {copy.profile.reportTitle}
            </AppText>
            <Choice testID="report-handle" title={copy.profile.reportHandle} selected={reason === 'handle'} onPress={() => setReason('handle')} />
            <Choice testID="report-name" title={copy.profile.reportName} selected={reason === 'name'} onPress={() => setReason('name')} />
            <Choice testID="report-other" title={copy.profile.reportOther} selected={reason === 'other'} onPress={() => setReason('other')} />
            <Button testID="report-send" title={copy.profile.reportSend} fullWidth disabled={!reason} loading={busy} onPress={() => void sendReport()} />
            <Button title={copy.profile.cancel} variant="ghost" fullWidth disabled={busy} onPress={() => setOverlay(null)} />
          </>
        ) : null}
      </Overlay>

      <HandleSheet {...handleGate.sheetProps} />
      <NudgeSheet visible={nudgeOpen} userId={userId} name={name} onClose={() => setNudgeOpen(false)} />
      <ToastHost />
    </View>
  );
}
