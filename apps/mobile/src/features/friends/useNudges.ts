/*
 * When nudges are fetched (ADR 0010 §2), and when the card on the Learn screen goes away. Rendered once, by the root layout.
 *
 * Signed in and nudges on: the unseen ones are fetched when the app opens and each time it becomes active (at most every
 * 10 minutes), and after a sync run ends (at most every minute). Guests, signed-out and expired sessions, builds without a
 * backend, and learners who turned nudges off make no request at all. Studying (the learner's XP growing here, or arriving
 * from another device through a sync) marks what is on the card seen.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useAppStore } from '@/data';

import { accountAvailable, useAccountStore } from '../account';
import { useFriendsStore } from './runtime';
import { NUDGE_AFTER_SYNC_GAP_MS, NUDGE_FETCH_GAP_MS } from './store';

export function useNudgeFetching(ready: boolean): void {
  const signedInId = useAccountStore((s) => (s.status === 'signed-in' ? (s.user?.id ?? null) : null));
  const enabled = useAppStore((s) => s.nudgePrefs.nudgesEnabled);
  const active = ready && accountAvailable && signedInId !== null && enabled;

  useEffect(() => {
    if (!active || signedInId === null) return;
    const friends = useFriendsStore.getState();
    const fetchNow = (minGapMs: number) => {
      void friends.enter(signedInId).then(() => useFriendsStore.getState().fetchNudges({ minGapMs }));
    };
    fetchNow(NUDGE_FETCH_GAP_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchNow(NUDGE_FETCH_GAP_MS);
    });
    const stopSync = useAppStore.subscribe((s, prev) => {
      if (prev.syncStatus === 'syncing' && s.syncStatus !== 'syncing') fetchNow(NUDGE_AFTER_SYNC_GAP_MS);
    });
    const stopStudy = useAppStore.subscribe((s, prev) => {
      if (prev.ready && s.ready && s.totalXp > prev.totalXp && useFriendsStore.getState().incoming.length > 0) void useFriendsStore.getState().dismissNudges();
    });
    return () => {
      appState.remove();
      stopSync();
      stopStudy();
    };
  }, [active, signedInId]);
}
