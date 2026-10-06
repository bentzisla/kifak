import type { SearchRow } from '@app/sync-protocol';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppText, Button, Card, Icon, Screen, useTheme } from '@/ui';

import { useAccountStore } from '../account';
import { BackRow } from '../account/AccountParts';
import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { useOnline } from '../account/useOnline';
import { actionErrorText, copy } from './copy';
import { hasPersonName, personInitialSource, personName } from './display';
import { announce, hapticLight, hapticSuccess } from './feedback';
import { FriendsIcon } from './FriendsIcon';
import { HandleSheet } from './HandleSheet';
import { useFriendsAccess, useFriendsSession, useHandleGate } from './hooks';
import { ConfirmBody, Overlay, SkeletonBlock } from './parts';
import { useFriendsStore } from './runtime';
import { searchKindOf, searchQueryOf, SEARCH_EXACT_FROM } from './search';
import { needsCopyButton, useInviteShare } from './share';
import { SignInPrompt } from './SignInPrompt';
import { showToast, ToastHost } from './toast';

const DEBOUNCE_MS = 400;
const RETRY_AFTER_RATE_LIMIT_MS = 5_000;
/** The server answers up to 10; the screen shows the first 8 (docs/screens/add-friend.md §4). */
const MAX_RESULTS = 8;

type Relation = 'none' | 'following' | 'requested' | 'follows_you';
type Search = { kind: 'idle' } | { kind: 'loading' } | { kind: 'results'; rows: SearchRow[] } | { kind: 'error'; slow: boolean };

/** /friends/add (docs/screens/add-friend.md §3.1): choose a handle, search by handle, share the invite link. */
export function AddFriendScreen() {
  const router = useRouter();
  const { mode, userId } = useFriendsAccess();
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/friends');
  }, [router]);

  if (mode === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="add-loading" />
      </Screen>
    );
  }
  if (mode !== 'signed-in' || !userId) {
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="add-screen">
          <BackRow onPress={back} testID="add-back" />
          <AppText variant="heH1" accessibilityRole="header">
            {copy.add.title}
          </AppText>
          <SignInPrompt mode={mode === 'unavailable' ? 'unavailable' : mode === 'expired' ? 'expired' : 'signed-out'} returnTo="/friends/add" />
        </View>
      </Screen>
    );
  }
  return <AddFriend userId={userId} onBack={back} />;
}

function AddFriend({ userId, onBack }: { userId: string; onBack: () => void }) {
  const { theme } = useTheme();
  const router = useRouter();
  const online = useOnline();
  const { actionsDisabled } = useFriendsSession(userId);
  const handleGate = useHandleGate();
  const askHandle = handleGate.ask;
  const { share, copyOnly, busy: sharing } = useInviteShare();

  const me = useFriendsStore((s) => s.me);
  const invite = useFriendsStore((s) => s.invite);
  const handlePromptSeen = useFriendsStore((s) => s.handlePromptSeen);
  const hydrated = useFriendsStore((s) => s.hydrated);
  const accountHandle = useAccountStore((s) => s.user?.handle ?? null);
  const [meFailed, setMeFailed] = useState(false);

  // The handle and the privacy switches: read once when the screen opens (needs the network).
  useEffect(() => {
    let live = true;
    void useFriendsStore
      .getState()
      .enter(userId)
      .then(() => useFriendsStore.getState().loadMe())
      .then((r) => live && setMeFailed(!r.ok));
    return () => {
      live = false;
    };
  }, [userId]);

  const noHandle = me ? me.handle === null : meFailed && accountHandle === null;

  // First time without a handle: the sheet opens by itself, once.
  const prompted = useRef(false);
  useEffect(() => {
    if (!hydrated || !me || me.handle !== null || handlePromptSeen || prompted.current) return;
    prompted.current = true;
    useFriendsStore.getState().markHandlePromptSeen();
    void askHandle();
  }, [hydrated, me, handlePromptSeen, askHandle]);

  // ---- search ----------------------------------------------------------------------------------------------------
  const [text, setText] = useState('');
  const query = searchQueryOf(text);
  // 3 or 4 characters find only the exact handle, 5 or more also the handles that start with the text (server F8).
  const searchKind = searchKindOf(query);
  const [search, setSearch] = useState<Search>({ kind: 'idle' });
  const [retryTick, setRetryTick] = useState(0);
  const seq = useRef(0);
  const [relations, setRelations] = useState<Record<string, Relation>>({});
  const [following, setFollowing] = useState<string | null>(null);

  useEffect(() => {
    seq.current += 1; // anything still on the wire is stale now
    if (query.length < SEARCH_EXACT_FROM || !online) {
      setSearch({ kind: 'idle' });
      return;
    }
    const timer = setTimeout(async () => {
      const mine = ++seq.current;
      setSearch({ kind: 'loading' });
      const res = await useFriendsStore.getState().search(query);
      if (mine !== seq.current) return;
      if (res.ok) {
        const rows = res.value.slice(0, MAX_RESULTS);
        setSearch({ kind: 'results', rows });
        announce(copy.add.resultsA11y(rows.length));
      } else if (res.reason === 'rate') {
        setSearch({ kind: 'error', slow: true });
        setTimeout(() => mine === seq.current && setRetryTick((n) => n + 1), RETRY_AFTER_RATE_LIMIT_MS);
      } else {
        setSearch({ kind: 'error', slow: false });
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, online, retryTick]);

  const relationOf = (row: SearchRow): Relation => relations[row.id] ?? row.relation;

  const follow = async (row: SearchRow) => {
    setFollowing(row.id);
    const res = await useFriendsStore.getState().followFlow(row.id, handleGate.ask);
    setFollowing(null);
    if (!res.ok) {
      const t = actionErrorText(res.reason);
      if (t) showToast(res.reason === 'offline' ? copy.offlineActions : t, 'error');
      return;
    }
    setRelations((r) => ({ ...r, [row.id]: res.value }));
    if (res.value === 'following') hapticSuccess();
    else hapticLight();
  };

  // A new invite link (F10): confirmed first, because the old link stops working for everyone who has it.
  const [rotateOpen, setRotateOpen] = useState(false);
  const [rotating, setRotating] = useState(false);
  const rotate = async () => {
    setRotating(true);
    const res = await useFriendsStore.getState().rotateInvite();
    setRotating(false);
    setRotateOpen(false);
    if (res.ok) {
      hapticSuccess();
      showToast(copy.add.inviteRotated, 'success');
      return;
    }
    // The old link is gone as soon as the server dropped it (the store then holds none): say which of the two happened.
    showToast(useFriendsStore.getState().invite === null ? copy.add.inviteRotateErrorDropped : copy.add.inviteRotateError, 'error');
  };

  const privacyLine = me ? (me.visibility === 'private' ? copy.add.privacyPrivate : me.searchable ? copy.add.privacyOpen : copy.add.privacyHidden) : null;
  const showCopy = needsCopyButton();
  const inviteBlocked = invite === null && !online;

  return (
    <View style={{ flex: 1 }} testID="add-screen">
      <Screen scroll scrollProps={{ keyboardShouldPersistTaps: 'handled' }}>
        <View style={{ gap: theme.space.s5 }}>
          <BackRow onPress={onBack} testID="add-back" />
          <AppText variant="heH1" accessibilityRole="header">
            {copy.add.title}
          </AppText>

          {noHandle ? (
            <Card variant="soft" style={{ gap: theme.space.s3 }} testID="add-handle-card">
              <AppText variant="heH3">{copy.add.handleCardTitle}</AppText>
              <AppText variant="heSmall" color="textSecondary">
                {copy.add.handleCardBody}
              </AppText>
              <Button testID="add-handle-choose" title={copy.add.handleCardCta} size="sm" disabled={actionsDisabled} onPress={() => void handleGate.ask()} />
            </Card>
          ) : null}

          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH3" accessibilityRole="header">
              {copy.add.searchTitle}
            </AppText>
            <View
              style={{
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space.s3,
                borderRadius: theme.radius.lg,
                borderWidth: 2,
                borderColor: theme.colors.border,
                backgroundColor: theme.colors.surface,
                paddingStart: theme.space.s5,
              }}
            >
              <FriendsIcon name="search" size={20} color="textTertiary" />
              <TextInput
                testID="add-search-input"
                value={text}
                onChangeText={setText}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                returnKeyType="search"
                placeholder={copy.add.placeholder}
                placeholderTextColor={theme.colors.textTertiary}
                accessibilityLabel={copy.add.searchTitle}
                accessibilityHint={copy.add.hint}
                style={{
                  flex: 1,
                  minHeight: 52,
                  fontFamily: theme.type.heBody.fontFamily,
                  fontSize: theme.type.heBody.fontSize,
                  color: theme.colors.text,
                  textAlign: 'auto',
                  writingDirection: 'auto',
                }}
              />
              {text.length > 0 ? (
                <Pressable testID="add-search-clear" accessibilityRole="button" accessibilityLabel={copy.add.clear} onPress={() => setText('')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name="close" size={20} color="textSecondary" />
                </Pressable>
              ) : null}
            </View>

            {searchKind === 'short' ? (
              <AppText variant="heCaption" color="textSecondary" testID="add-search-hint">
                {copy.add.hint}
              </AppText>
            ) : !online ? (
              <Card variant="soft" testID="add-search-offline" accessibilityLiveRegion="polite">
                <AppText variant="heSmall" color="textSecondary">
                  {copy.add.offline}
                </AppText>
              </Card>
            ) : search.kind === 'loading' ? (
              <View style={{ gap: theme.space.s3 }} testID="add-search-loading" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                <SkeletonBlock height={72} />
                <SkeletonBlock height={72} />
              </View>
            ) : search.kind === 'error' ? (
              <AppText variant="heSmall" color="textSecondary" testID="add-search-error" accessibilityLiveRegion="polite">
                {search.slow ? copy.add.slow : copy.add.error}
              </AppText>
            ) : search.kind === 'results' ? (
              search.rows.length === 0 ? (
                <AppText variant="heSmall" color="textSecondary" testID="add-search-empty" accessibilityLiveRegion="polite">
                  {searchKind === 'exact' ? copy.add.emptyExact : copy.add.empty}
                </AppText>
              ) : (
                <View style={{ gap: theme.space.s3 }} testID="add-search-results">
                  {searchKind === 'exact' ? (
                    <AppText variant="heCaption" color="textSecondary" testID="add-search-hint-exact">
                      {copy.add.hintExact}
                    </AppText>
                  ) : null}
                  {search.rows.map((row) => {
                    const relation = relationOf(row);
                    const done = relation === 'following' || relation === 'requested';
                    const name = personName(row);
                    return (
                      <Card key={row.id} variant="flat" style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: theme.space.s4 }} testID={`result-${row.id}`}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={copy.add.openA11y(name, row.handle)}
                          onPress={() => router.push(`/friend/${row.id}`)}
                          style={{ flex: 1, minWidth: 160, flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}
                          testID={`result-open-${row.id}`}
                        >
                          <PersonAvatar name={personInitialSource(row)} userId={row.id} size="sm" />
                          <View style={{ flex: 1 }}>
                            <AppText variant="heBodyStrong" numberOfLines={1}>
                              {name}
                            </AppText>
                            {hasPersonName(row) ? (
                              <AppText variant="heCaption" color="textTertiary">
                                {ltr(`@${row.handle}`)}
                              </AppText>
                            ) : null}
                          </View>
                        </Pressable>
                        <Button
                          testID={`result-follow-${row.id}`}
                          title={relation === 'following' ? copy.add.following : relation === 'requested' ? copy.add.requested : row.private ? copy.add.followPrivate : copy.add.follow}
                          variant={done ? 'secondary' : 'primary'}
                          size="sm"
                          disabled={done || actionsDisabled}
                          loading={following === row.id}
                          accessibilityLabel={done ? undefined : copy.add.followA11y(name)}
                          onPress={() => void follow(row)}
                        />
                      </Card>
                    );
                  })}
                </View>
              )
            ) : null}
          </View>

          <Card variant="raised" style={{ gap: theme.space.s4 }} testID="add-invite-card">
            <AppText variant="heH3" accessibilityRole="header">
              {copy.add.inviteTitle}
            </AppText>
            <AppText variant="heBody" color="textSecondary">
              {copy.add.inviteBody}
            </AppText>
            {invite ? (
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{ backgroundColor: theme.colors.bgSunken, borderRadius: theme.radius.pill, paddingHorizontal: theme.space.s5, paddingVertical: theme.space.s3 }}
              >
                <AppText variant="heSmall" color="textSecondary" numberOfLines={1} ellipsizeMode="middle" selectable testID="add-invite-url" style={{ textAlign: 'left', writingDirection: 'ltr' }}>
                  {invite.url}
                </AppText>
              </View>
            ) : null}
            <Button testID="add-invite-share" title={copy.add.inviteShare} size="lg" fullWidth loading={sharing} disabled={inviteBlocked} onPress={() => { hapticLight(); void share(); }} />
            {showCopy ? <Button testID="add-invite-copy" title={copy.add.inviteCopy} variant="ghost" fullWidth disabled={inviteBlocked || sharing} onPress={() => void copyOnly()} /> : null}
            {inviteBlocked ? (
              <AppText variant="heSmall" color="textSecondary">
                {copy.add.inviteOffline}
              </AppText>
            ) : null}
            {invite ? (
              <>
                <Button testID="add-invite-rotate" title={copy.add.inviteRotate} variant="ghost" fullWidth disabled={actionsDisabled || sharing} onPress={() => setRotateOpen(true)} />
                {actionsDisabled ? (
                  <AppText variant="heSmall" color="textSecondary" testID="add-invite-rotate-offline">
                    {copy.add.inviteRotateOffline}
                  </AppText>
                ) : null}
              </>
            ) : null}
          </Card>

          <Pressable testID="add-privacy" accessibilityRole="button" onPress={() => router.push('/friends/settings')} accessibilityLabel={`${copy.add.privacyTitle}. ${privacyLine ?? ''}`}>
            <Card variant="flat" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
              <View style={{ flex: 1 }}>
                <AppText variant="heBodyStrong">{copy.add.privacyTitle}</AppText>
                {privacyLine ? (
                  <AppText variant="heSmall" color="textSecondary">
                    {privacyLine}
                  </AppText>
                ) : null}
              </View>
              <Icon name="chevron" size={20} color="textTertiary" />
            </Card>
          </Pressable>
        </View>
      </Screen>
      <Overlay visible={rotateOpen} placement="center" onClose={() => setRotateOpen(false)} dismissable={!rotating} testID="add-rotate-overlay">
        <ConfirmBody
          testID="add-rotate"
          title={copy.add.inviteRotateTitle}
          body={copy.add.inviteRotateBody}
          confirmLabel={copy.add.inviteRotateConfirm}
          cancelLabel={copy.add.inviteRotateCancel}
          busy={rotating}
          onConfirm={() => void rotate()}
          onCancel={() => setRotateOpen(false)}
        />
      </Overlay>
      <HandleSheet {...handleGate.sheetProps} initial={me?.handle ?? ''} />
      <ToastHost />
    </View>
  );
}
