import type { PersonRow } from '@app/sync-protocol';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, useTheme } from '@/ui';

import { ltr } from '../account/format';
import { PersonAvatar } from '../account/PersonAvatar';
import { copy } from './copy';
import { hasPersonName, personInitialSource, personName } from './display';
import { FriendsIcon } from './FriendsIcon';
import { IconButton, Overlay } from './parts';
import { useFriendsStore } from './runtime';
import { showToast } from './toast';

type RowMode = 'closed' | 'actions' | 'remove' | 'block';

/**
 * The people who follow the account (docs/screens/friends.md §3.4): a sheet that loads the list when it opens. Each row
 * has a "more" button that opens its actions inline (remove from followers, block) and asks for confirmation in place:
 * no second modal on top of the sheet. Both actions need the network.
 */
export function FollowersSheet({ visible, onClose, disabled }: { visible: boolean; onClose: () => void; disabled: boolean }) {
  const { theme } = useTheme();
  const followers = useFriendsStore((s) => s.followers);
  const [failed, setFailed] = useState<'offline' | 'other' | null>(null);
  const [open, setOpen] = useState<{ id: string; mode: RowMode } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setOpen(null);
    setFailed(null);
    void useFriendsStore
      .getState()
      .loadFollowers()
      .then((r) => setFailed(r.ok ? null : r.reason === 'offline' ? 'offline' : 'other'));
  }, [visible]);

  const act = async (person: PersonRow, kind: 'remove' | 'block') => {
    setBusy(true);
    const store = useFriendsStore.getState();
    const res = kind === 'remove' ? await store.removeFollower(person.id) : await store.block(person.id, { displayName: person.displayName, handle: person.handle });
    setBusy(false);
    if (res.ok) {
      setOpen(null);
      showToast(kind === 'remove' ? copy.followers.removed : copy.profile.blockDone, 'success');
    } else {
      showToast(copy.actionError, 'error');
    }
  };

  return (
    <Overlay visible={visible} placement="bottom" onClose={onClose} scroll testID="followers-sheet" dismissable={!busy}>
      <AppText variant="heH2" accessibilityRole="header">
        {copy.followers.title}
      </AppText>
      {followers === null ? (
        <AppText variant="heBody" color="textSecondary" accessibilityLiveRegion="polite" testID="followers-load-failed">
          {failed === 'offline' ? copy.followers.offline : failed ? copy.followers.loadFailed : ' '}
        </AppText>
      ) : followers.length === 0 ? (
        <AppText variant="heBody" color="textSecondary" testID="followers-empty">
          {copy.followers.empty}
        </AppText>
      ) : (
        followers.map((person) => {
          const mode = open?.id === person.id ? open.mode : 'closed';
          const name = personName(person);
          return (
            <View key={person.id} style={{ gap: theme.space.s3 }} testID={`follower-${person.id}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, minHeight: 56 }}>
                <PersonAvatar name={personInitialSource(person)} userId={person.id} size="sm" />
                <View style={{ flex: 1 }}>
                  <AppText variant="heBodyStrong" numberOfLines={1}>
                    {name}
                  </AppText>
                  {person.handle && hasPersonName(person) ? (
                    <AppText variant="heCaption" color="textTertiary">
                      {ltr(`@${person.handle}`)}
                    </AppText>
                  ) : null}
                </View>
                <IconButton
                  testID={`follower-more-${person.id}`}
                  label={copy.followers.more(name)}
                  disabled={disabled || busy}
                  onPress={() => setOpen(mode === 'closed' ? { id: person.id, mode: 'actions' } : null)}
                >
                  <FriendsIcon name="more" size={22} />
                </IconButton>
              </View>
              {mode === 'actions' ? (
                <View style={{ flexDirection: 'row', gap: theme.space.s4 }}>
                  <View style={{ flex: 1 }}>
                    <Button testID={`follower-remove-${person.id}`} title={copy.followers.remove} variant="secondary" size="sm" fullWidth onPress={() => setOpen({ id: person.id, mode: 'remove' })} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button testID={`follower-block-${person.id}`} title={copy.followers.block} variant="secondary" size="sm" fullWidth onPress={() => setOpen({ id: person.id, mode: 'block' })} />
                  </View>
                </View>
              ) : null}
              {mode === 'remove' || mode === 'block' ? (
                <Card variant="soft" style={{ gap: theme.space.s3 }} accessibilityLiveRegion="polite">
                  <AppText variant="heBodyStrong">{mode === 'remove' ? copy.followers.removeTitle(name) : copy.profile.blockTitle(name)}</AppText>
                  <AppText variant="heSmall" color="textSecondary">
                    {mode === 'remove' ? copy.followers.removeBody(name) : copy.profile.blockBody(name)}
                  </AppText>
                  <View style={{ flexDirection: 'row', gap: theme.space.s4 }}>
                    <View style={{ flex: 1 }}>
                      <Button
                        testID={`follower-confirm-${person.id}`}
                        title={mode === 'remove' ? copy.followers.removeConfirm : copy.profile.blockConfirm}
                        variant="danger"
                        size="sm"
                        fullWidth
                        loading={busy}
                        onPress={() => void act(person, mode)}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button title={copy.followers.cancel} variant="ghost" size="sm" fullWidth disabled={busy} onPress={() => setOpen({ id: person.id, mode: 'actions' })} />
                    </View>
                  </View>
                </Card>
              ) : null}
            </View>
          );
        })
      )}
      {disabled ? (
        <AppText variant="heSmall" color="textSecondary">
          {copy.offlineActions}
        </AppText>
      ) : null}
      <Button testID="followers-close" title={copy.back} variant="ghost" fullWidth onPress={onClose} />
    </Overlay>
  );
}
