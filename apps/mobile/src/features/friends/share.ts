/*
 * Sharing the invite link (docs/screens/add-friend.md §3.2). Native: the system share sheet (`Share.share`). Web: the
 * browser's own share (`navigator.share`, which `Share.share` uses where it exists), else the link is copied.
 * The link is created once (`POST /v1/invites`) and kept with the offline copy, so sharing works without a network.
 * A share that was dismissed says nothing.
 */
import { useCallback, useState } from 'react';
import { Platform, Share } from 'react-native';

import { copy } from './copy';
import { useFriendsStore } from './runtime';
import { showToast } from './toast';

const canShareOnWeb = (): boolean => Platform.OS !== 'web' || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

/** Web without the browser's share: the "copy the link" button is shown. */
export const needsCopyButton = (): boolean => Platform.OS === 'web' && !canShareOnWeb();

export async function copyLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    showToast(copy.add.inviteCopied, 'success');
    return true;
  } catch {
    showToast(copy.add.inviteError, 'error');
    return false;
  }
}

export function useInviteShare() {
  const [busy, setBusy] = useState(false);

  const link = useCallback(async () => {
    const res = await useFriendsStore.getState().createInvite();
    if (!res.ok) showToast(res.reason === 'offline' ? copy.add.inviteOffline : copy.add.inviteError, 'error');
    return res.ok ? res.value.url : null;
  }, []);

  const share = useCallback(async () => {
    setBusy(true);
    try {
      const url = await link();
      if (!url) return;
      try {
        await Share.share({ message: copy.add.inviteMessage(url) });
      } catch (e) {
        if ((e as { name?: string } | null)?.name === 'AbortError') return; // the person closed the browser's share sheet
        if (Platform.OS === 'web') await copyLink(url);
        else showToast(copy.add.inviteError, 'error');
      }
    } finally {
      setBusy(false);
    }
  }, [link]);

  const copyOnly = useCallback(async () => {
    setBusy(true);
    try {
      const url = await link();
      if (url) await copyLink(url);
    } finally {
      setBusy(false);
    }
  }, [link]);

  return { share, copyOnly, busy };
}
