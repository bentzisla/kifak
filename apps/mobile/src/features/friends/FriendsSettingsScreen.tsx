import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { useAppStore } from '@/data';
import { correctHaptic } from '@/features/lesson/haptics';
import { initialTapState, registerTap, type TapState } from '@/features/profile/egg';
import { AppText, Button, Card, Screen, useTheme } from '@/ui';
import { Divider, SectionTitle, SwitchRow } from '@/features/profile/parts';

import { BackRow } from '../account/AccountParts';
import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { copy } from './copy';
import { hasPersonName, personInitialSource, personName } from './display';
import { HandleSheet } from './HandleSheet';
import { useFriendsAccess, useFriendsSession, useHandleGate } from './hooks';
import { nudgeCopy } from './nudgeCopy';
import { StatePanel } from './parts';
import { useFriendsStore } from './runtime';
import { SignInPrompt } from './SignInPrompt';
import { showToast, ToastHost } from './toast';

/**
 * /friends/settings: the handle, the private-account switch, hiding from search and the blocked list with unblock
 * (docs/screens/add-friend.md §3.4, friend-profile.md). Everything here needs the network; offline the switches are
 * disabled with a note.
 */
export function FriendsSettingsScreen() {
  const router = useRouter();
  const { mode, userId } = useFriendsAccess();
  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/friends');
  }, [router]);

  if (mode === 'loading') {
    return (
      <Screen>
        <View style={{ flex: 1 }} testID="settings-loading" />
      </Screen>
    );
  }
  if (mode !== 'signed-in' || !userId) {
    return (
      <Screen scroll>
        <View style={{ gap: 16 }} testID="settings-screen">
          <BackRow onPress={back} testID="settings-back" />
          <AppText variant="heH1" accessibilityRole="header">
            {copy.settings.title}
          </AppText>
          <SignInPrompt mode={mode === 'unavailable' ? 'unavailable' : mode === 'expired' ? 'expired' : 'signed-out'} />
        </View>
      </Screen>
    );
  }
  return <Settings userId={userId} onBack={back} />;
}

function Settings({ userId, onBack }: { userId: string; onBack: () => void }) {
  const { theme } = useTheme();
  const { actionsDisabled } = useFriendsSession(userId);
  const handleGate = useHandleGate();
  const me = useFriendsStore((s) => s.me);
  const blocked = useFriendsStore((s) => s.blocked);
  const [meFailed, setMeFailed] = useState(false);
  const [blockedFailed, setBlockedFailed] = useState(false);
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const nudgesEnabled = useAppStore((s) => s.nudgePrefs.nudgesEnabled);
  const customUnlocked = useAppStore((s) => s.nudgePrefs.customNudgeUnlocked);
  const setNudgePrefs = useAppStore((s) => s.setNudgePrefs);
  const titleTaps = useRef<TapState>(initialTapState);

  // ADR 0010 §2: seven quick taps on the title unlock a free-text nudge on this device. Nothing in the UI says so.
  const onTitleTap = () => {
    const { triggered, ...next } = registerTap(titleTaps.current, Date.now());
    titleTaps.current = next;
    if (!triggered || useAppStore.getState().nudgePrefs.customNudgeUnlocked) return;
    correctHaptic();
    void setNudgePrefs({ customNudgeUnlocked: true });
    showToast(nudgeCopy.customUnlocked, 'success');
  };

  useEffect(() => {
    let live = true;
    void (async () => {
      const store = useFriendsStore.getState();
      await store.enter(userId);
      const [m, b] = await Promise.all([store.loadMe(), store.loadBlocked()]);
      if (live) {
        setMeFailed(!m.ok);
        setBlockedFailed(!b.ok);
      }
    })();
    return () => {
      live = false;
    };
  }, [userId]);

  const change = async (run: () => Promise<{ ok: boolean }>) => {
    const res = await run();
    if (!res.ok) showToast(copy.settings.saveError, 'error');
  };

  const unblock = async (id: string) => {
    setUnblocking(id);
    const res = await useFriendsStore.getState().unblock(id);
    setUnblocking(null);
    if (res.ok) showToast(copy.profile.unblocked, 'success');
    else showToast(copy.actionError, 'error');
  };

  const handle = me?.handle ?? null;

  return (
    <View style={{ flex: 1 }} testID="settings-screen">
      <Screen scroll scrollProps={{ keyboardShouldPersistTaps: 'handled' }}>
        <View style={{ gap: theme.space.s5 }}>
          <BackRow onPress={onBack} testID="settings-back" />
          <Pressable testID="settings-title" accessible={false} onPress={onTitleTap}>
            <AppText variant="heH1" accessibilityRole="header">
              {copy.settings.title}
            </AppText>
          </Pressable>

          {!me && meFailed ? (
            <StatePanel icon="cloud" testID="settings-error" title={copy.errorTitle} body={copy.settings.loadError} />
          ) : null}

          {me ? (
            <>
              <SectionTitle>{copy.settings.handleTitle}</SectionTitle>
              <Card variant="flat" style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
                <View style={{ flex: 1 }}>
                  <AppText variant="heBodyStrong" testID="settings-handle">
                    {handle ? ltr(`@${handle}`) : copy.settings.handleNone}
                  </AppText>
                  <AppText variant="heCaption" color="textSecondary">
                    {copy.handle.visible}
                  </AppText>
                </View>
                <Button testID="settings-handle-edit" title={handle ? copy.settings.handleChange : copy.settings.handleChoose} size="sm" variant="secondary" disabled={actionsDisabled} onPress={() => void handleGate.ask()} />
              </Card>

              <SectionTitle>{copy.add.privacyTitle}</SectionTitle>
              <Card variant="flat">
                <SwitchRow
                  testID="settings-private"
                  title={copy.settings.privateTitle}
                  note={copy.settings.privateNote}
                  value={me.visibility === 'private'}
                  disabled={actionsDisabled}
                  onChange={(v) => void change(() => useFriendsStore.getState().setPrivate(v))}
                />
                <Divider />
                <SwitchRow
                  testID="settings-searchable"
                  title={copy.settings.searchableTitle}
                  note={copy.settings.searchableNote}
                  value={me.searchable}
                  disabled={actionsDisabled}
                  onChange={(v) => void change(() => useFriendsStore.getState().setSearchable(v))}
                />
              </Card>
              {actionsDisabled ? (
                <AppText variant="heSmall" color="textSecondary" testID="settings-offline">
                  {copy.settings.offlineNote}
                </AppText>
              ) : null}
            </>
          ) : null}

          <SectionTitle>{nudgeCopy.settingsSection}</SectionTitle>
          <Card variant="flat">
            <SwitchRow
              testID="settings-nudges"
              title={nudgeCopy.settingTitle}
              note={nudgeCopy.settingNote}
              value={nudgesEnabled}
              onChange={(v) => void setNudgePrefs({ nudgesEnabled: v })}
            />
            {customUnlocked ? (
              <>
                <Divider />
                <SwitchRow
                  testID="settings-nudge-custom"
                  title={nudgeCopy.customSettingTitle}
                  value
                  onChange={(v) => void setNudgePrefs({ customNudgeUnlocked: v })}
                />
              </>
            ) : null}
          </Card>

          <SectionTitle>{copy.settings.blockedTitle}</SectionTitle>
          <AppText variant="heSmall" color="textSecondary">
            {copy.settings.blockedNote}
          </AppText>
          {blocked === null ? (
            blockedFailed ? (
              <AppText variant="heSmall" color="textSecondary">
                {copy.settings.loadError}
              </AppText>
            ) : null
          ) : blocked.length === 0 ? (
            <AppText variant="heBody" color="textSecondary" testID="settings-blocked-empty">
              {copy.settings.blockedEmpty}
            </AppText>
          ) : (
            <Card variant="flat" style={{ gap: theme.space.s4 }} testID="settings-blocked">
              {blocked.map((person, i) => (
                <View key={person.id} style={{ gap: theme.space.s4 }} testID={`blocked-${person.id}`}>
                  {i > 0 ? <Divider /> : null}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
                    <PersonAvatar name={personInitialSource(person)} userId={person.id} size="sm" />
                    <View style={{ flex: 1 }}>
                      <AppText variant="heBodyStrong" numberOfLines={1}>
                        {personName(person)}
                      </AppText>
                      {person.handle && hasPersonName(person) ? (
                        <AppText variant="heCaption" color="textTertiary">
                          {ltr(`@${person.handle}`)}
                        </AppText>
                      ) : null}
                    </View>
                    <Button
                      testID={`unblock-${person.id}`}
                      title={copy.settings.unblock}
                      size="sm"
                      variant="secondary"
                      disabled={actionsDisabled}
                      loading={unblocking === person.id}
                      accessibilityLabel={copy.settings.unblockA11y(personName(person))}
                      onPress={() => void unblock(person.id)}
                    />
                  </View>
                </View>
              ))}
            </Card>
          )}
        </View>
      </Screen>
      <HandleSheet {...handleGate.sheetProps} initial={handle ?? ''} />
      <ToastHost />
    </View>
  );
}
