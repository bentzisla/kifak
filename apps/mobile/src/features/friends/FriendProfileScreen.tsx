import { USER_ID_PATTERN, type FullSummary, type ReportReason, type UserSummary } from '@app/sync-protocol';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import { Pressable, RefreshControl, Text, View } from 'react-native';

import { resolveGender } from '@app/core';

import { getUnit, lexicon, useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AccentProvider, AppText, Button, Card, Icon, Screen, accentForUnit, fonts, light, mk, mockBg2, useTheme } from '@/ui';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { Choice } from '@/features/onboarding/Choice';

import { BackRow } from '../account/AccountParts';
import { ltr } from '../account/format';
import { initialsOf } from '../account/avatar';
import { avatarTone } from '../account/PersonAvatar';
import { agoHe } from './ago';
import { actionErrorText, copy } from './copy';
import {
  activityDays,
  friendLevel,
  friendStreakNow,
  friendWeek,
  activeDayCount,
  type ActivityDay,
  hasPersonName,
  personInitialSource,
  personName,
  unitInfoOf,
} from './display';
import type { FailureKind } from './errors';
import { hapticLight, hapticSuccess } from './feedback';
import { FriendsIcon } from './FriendsIcon';
import { HandleSheet } from './HandleSheet';
import { useCourseView, useFriendsAccess, useFriendsSession, useHandleGate, useNow, useToday } from './hooks';
import { levelText } from './LevelScale';
import { nudgeCopy } from './nudgeCopy';
import { nudgeState } from './nudgeRules';
import { NudgeSheet } from './NudgeSheet';
import { ConfirmBody, IconButton, Overlay, RetryButton, SheetRow, SkeletonBlock, StatePanel } from './parts';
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

/** The mockup's `.kpis div`: a sunken tile with a heavy number over a quiet label. */
function Kpi({ value, label, testID }: { value: string; label: string; testID?: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flex: 1, backgroundColor: mockBg2(c, colorScheme), borderRadius: mkRadius(16), padding: mk(8), alignItems: 'center' }} accessible accessibilityLabel={`${value} ${label}`} testID={testID}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(20), lineHeight: mkLine(26), color: c.text, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(11), lineHeight: mkLine(15), color: c.textSecondary, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

/** The mockup's grey `.btn` beside "send a nudge": the follow state, ink on the sunken grey. */
function GreyAction({ title, onPress, disabled, testID, accessibilityLabel }: { title: string; onPress: () => void; disabled: boolean; testID: string; accessibilityLabel: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: mk(46), borderRadius: mkRadius(23), alignItems: 'center', justifyContent: 'center', paddingHorizontal: mk(14), backgroundColor: mockBg2(c, colorScheme), opacity: disabled ? 0.6 : pressed ? 0.8 : 1 })}
    >
      <AppText style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(15), lineHeight: mkLine(20), color: c.text }}>{title}</AppText>
    </Pressable>
  );
}

/** The mockup's `.arch`: the friend's initial (or photo) in an arch, on their fixed tone. */
function ArchAvatar({ name, userId, photoUrl, showPhoto }: { name: string; userId: string; photoUrl?: string | null; showPhoto: boolean }) {
  const [failed, setFailed] = useState(false);
  const w = mk(76);
  const h = mk(88);
  const photo = showPhoto && photoUrl && !failed ? photoUrl : null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: w, height: h, borderTopLeftRadius: w / 2, borderTopRightRadius: w / 2, borderBottomLeftRadius: mkRadius(14), borderBottomRightRadius: mkRadius(14), overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: avatarTone(userId) }}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: w, height: h }} contentFit="cover" onError={() => setFailed(true)} />
      ) : (
        <Text style={{ color: light.onPrimaryFill, fontFamily: fonts.fontUi[900], fontSize: mkFont(34), lineHeight: mkLine(44) }}>{initialsOf(name)}</Text>
      )}
    </View>
  );
}

/** The mockup's `.fwhere`: "now in" and the friend's unit, on that unit's colour, with the unit's key word in Arabic. */
function WhereBanner({ unitId, number, title }: { unitId: string; number: number; title: string }) {
  const gender = useAppStore((st) => st.prefs.addressGender);
  const keyId = (getUnit(unitId)?.newItems ?? []).find((id) => !id.startsWith('g.') && lexicon[id]);
  const keyWord = keyId ? resolveGender(lexicon[keyId]!.text, gender).ar : null;
  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      <WhereBody keyWord={keyWord} label={number === 0 ? title : `${copy.profile.unitWord} ${number} · ${title}`} />
    </AccentProvider>
  );
}

function WhereBody({ keyWord, label }: { keyWord: string | null; label: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View testID="friend-where" accessible accessibilityLabel={`${copy.profile.nowIn} ${label}`} style={{ minHeight: mk(44), borderRadius: mkRadius(14), backgroundColor: c.primaryFill, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: mk(14), paddingVertical: mk(4), gap: mk(10) }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(14), color: c.onPrimaryFill, opacity: 0.9, textAlign: textAlignStart }}>{copy.profile.nowIn}</Text>
        <Text numberOfLines={1} style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18), color: c.onPrimaryFill, textAlign: textAlignStart }}>{label}</Text>
      </View>
      {keyWord ? <Text accessibilityLanguage="ar" numberOfLines={1} style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(20), lineHeight: mkLine(34), color: c.onPrimaryFill, writingDirection: 'rtl', maxWidth: '45%' }}>{keyWord}</Text> : null}
    </View>
  );
}

/** The mockup's `.heat`: the last 30 days as squares, ten to a row, oldest first from the right; a day with activity is filled. */
function MonthSquares({ days }: { days: readonly ActivityDay[] }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const n = activeDayCount(days);
  const rows = [days.slice(0, 10), days.slice(10, 20), days.slice(20, 30)];
  return (
    <View style={{ gap: mk(6) }} testID="friend-activity" accessible accessibilityLabel={copy.profile.activityA11y(n, days.length)}>
      <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16), color: c.text, textAlign: textAlignStart }}>{copy.profile.activity30Title}</Text>
      <View style={{ gap: mk(4) }}>
        {rows.map((row, r) => (
          <View key={r} style={{ flexDirection: rowFromRight, gap: mk(4) }}>
            {row.map((d) => (
              <View key={d.day} style={{ flex: 1, aspectRatio: 1, borderRadius: mkRadius(4), backgroundColor: d.active ? c.primaryFill : mockBg2(c, colorScheme) }} />
            ))}
          </View>
        ))}
      </View>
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
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={copy.back} testID="friend-back" hitSlop={10} style={{ minWidth: 44, minHeight: 44, justifyContent: 'center' }}>
        <View style={{ transform: [{ rotate: '-90deg' }], alignSelf: 'flex-start' }}>
          <Icon name="chevronDown" size={24} color="textSecondary" />
        </View>
      </Pressable>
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
    const streak = full ? friendStreakNow(full, today) : 0;
    const level = full ? friendLevel(full.completedLessons, view.sections) : null;
    const unit = full ? unitInfoOf(full.currentStepId, view.index) : null;
    const month30 = full ? activityDays(full, today, 30) : null;
    // An older server sends no 30-day list: the week dots stand in for the squares, and the week's count for the month's.
    const week = full && !month30 ? friendWeek(full, today) : null;
    const followsMe = relation === 'follows_you';
    // The friend's latest day of activity: the fresher of the profile and the list row.
    const latestDay = [full?.lastActiveDay, listRow?.lastActiveDay].filter((d): d is string => typeof d === 'string').sort().pop() ?? null;
    const nudge = nudgeState(listRow ? { id: userId, mutual: listRow.mutual, lastActiveDay: latestDay } : null, today, nudgedToday);
    const showPhoto = !!full && relation !== 'none';
    const handleLine = [data.handle && hasPersonName(data) ? ltr(`@${data.handle}`) : null, followsMe ? copy.profile.followsMe : null].filter(Boolean).join(' · ');

    // The mockup's `.fact`: "send a nudge" in the friend's unit colour beside the follow state in grey.
    const nudgeButton =
      nudge === 'can' || nudge === 'sent' ? (
        <AccentProvider accent={accentForUnit(unit?.unitId ?? null)}>
          <Button testID={`nudge-${userId}`} title={nudge === 'sent' ? nudgeCopy.sentToday : copy.profile.sendNudge} size="lg" fullWidth disabled={nudge === 'sent'} accessibilityLabel={nudge === 'sent' ? nudgeCopy.sentToday : nudgeCopy.buttonA11y(name)} onPress={() => setNudgeOpen(true)} />
        </AccentProvider>
      ) : null;
    let button: ReactNode = null;
    if (relation === 'following') {
      button = <GreyAction testID="friend-follow" title={copy.profile.followingCheck} disabled={busy || actionsDisabled} accessibilityLabel={copy.profile.followingA11y(name)} onPress={() => setOverlay('unfollow')} />;
    } else if (relation === 'requested') {
      button = <GreyAction testID="friend-follow" title={copy.profile.requested} disabled={busy || actionsDisabled} accessibilityLabel={copy.profile.requestedA11y} onPress={() => void cancelRequest()} />;
    } else if (relation !== 'self') {
      button = <Button testID="friend-follow" title={data.private ? copy.profile.followPrivate : copy.profile.follow} size="lg" fullWidth loading={busy} disabled={actionsDisabled} accessibilityLabel={copy.profile.followA11y(name)} onPress={() => void follow()} />;
    }

    body = (
      <View style={{ gap: mk(12) }}>
        <View style={{ alignItems: 'center', gap: 2 }}>
          <ArchAvatar name={personInitialSource(data)} userId={data.id} photoUrl={full?.avatarUrl} showPhoto={showPhoto} />
          <Text accessibilityRole="header" testID="friend-name" style={{ marginTop: mk(6), fontFamily: fonts.fontUi[900], fontSize: mkFont(20), lineHeight: mkLine(28), color: theme.colors.text, textAlign: 'center' }}>
            {name}
          </Text>
          {handleLine ? (
            <Text testID="friend-handle" style={{ fontFamily: fonts.fontUi[500], fontSize: mkFont(12), lineHeight: mkLine(17), color: theme.colors.textSecondary, textAlign: 'center' }}>
              {handleLine}
            </Text>
          ) : null}
        </View>

        {full && level ? (
          <>
            {unit ? <WhereBanner unitId={unit.unitId} number={unit.number} title={unit.title} /> : null}
            <View style={{ flexDirection: rowFromRight, gap: mk(6) }} testID="friend-stats">
              <Kpi value={String(streak)} label={streak === 1 ? copy.profile.statStreakOne : copy.profile.statStreak} />
              <Kpi value={levelText(level.level)} label={copy.profile.statLevel} testID="friend-level-current" />
              {month30 ? <Kpi value={String(activeDayCount(month30))} label={copy.profile.statMonth} /> : <Kpi value={String(full.streakLongest)} label={copy.profile.statLongest} />}
            </View>
            {month30 ? <MonthSquares days={month30} /> : week ? <WeekDots week={week} labels testID="friend-week" /> : null}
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

        <View style={{ flexDirection: rowFromRight, gap: mk(8), marginTop: mk(4) }}>
          {nudgeButton ? <View style={{ flex: 1 }}>{nudgeButton}</View> : null}
          {button ? <View style={{ flex: 1 }}>{button}</View> : null}
        </View>
        {relation === 'requested' ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {copy.profile.requestedHint}
          </AppText>
        ) : null}
        {nudge === 'studied' ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="friend-studied-today">
            {nudgeCopy.studiedToday}
          </AppText>
        ) : null}
        {actionsDisabled && button ? (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="friend-offline-actions">
            {copy.offlineActions}
          </AppText>
        ) : null}

        {entry && entry.fetchedAt > 0 && stale === 'offline' ? (
          <AppText variant="heCaption" color="textTertiary" testID="friend-updated">
            {copy.offlineBanner(agoHe(entry.fetchedAt, now))}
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
