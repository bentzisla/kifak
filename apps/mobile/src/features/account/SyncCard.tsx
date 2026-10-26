import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, Card, Icon, useNow, useTheme } from '@/ui';

import { copy } from './copy';
import { pendingText, syncLine } from './syncLine';
import { useOnline } from './useOnline';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The button never flashes: a sync that answers at once still shows its spinner for this long. */
const MIN_SPINNER_MS = 400;

/**
 * The sync card of /account (docs/screens/account.md §3.3): when the account last synced, what is waiting, and "sync
 * now". A sync that runs by itself and fails changes nothing here but an older time; only the learner's own tap can
 * show the neutral "could not sync" line, and being offline is a state, not an error.
 */
export function SyncCard() {
  const { theme } = useTheme();
  const status = useAppStore((s) => s.syncStatus);
  const lastSyncAt = useAppStore((s) => s.lastSyncAt);
  const unsynced = useAppStore((s) => s.unsyncedCount);
  // Events the server refused for good (audit DATA-04): on this device only, so the learner is told once.
  const rejected = useAppStore((s) => s.rejectedCount);
  const online = useOnline();
  const now = useNow(30_000);
  const [manual, setManual] = useState(false);
  const [manualFailed, setManualFailed] = useState(false);

  // What is waiting is counted when the card is shown and after every sync, not on every session.
  useEffect(() => {
    void useAppStore.getState().refreshUnsynced();
  }, [lastSyncAt]);

  const syncNow = useCallback(async () => {
    setManual(true);
    setManualFailed(false);
    const [report] = await Promise.all([useAppStore.getState().syncNow('manual'), wait(MIN_SPINNER_MS)]);
    setManual(false);
    // Offline has its own line, and "no sync ran" (an app that is too old, nobody signed in) is shown by the status.
    // A paced sync (429) is neither: the rest of the backlog goes out by itself after the server's Retry-After.
    setManualFailed(
      report !== undefined && report.status !== 'ok' && report.status !== 'offline' && report.status !== 'upgrade_required' && report.status !== 'rate_limited',
    );
  }, []);

  const line = syncLine({ status, lastSyncAt, now, online, manualFailed });
  const pending = pendingText(unsynced);

  return (
    <Card variant="flat" style={{ gap: theme.space.s2 }} testID="account-sync">
      <AppText variant="heH3">{copy.sync.title}</AppText>
      <View style={{ flexDirection: 'row', gap: theme.space.s2, alignItems: 'flex-start' }}>
        {line.neutral ? (
          <View style={{ paddingTop: 2 }}>
            <Icon name="info" size={16} color="textSecondary" />
          </View>
        ) : null}
        <AppText variant="heSmall" color="textSecondary" testID="account-sync-status" style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {line.text}
        </AppText>
      </View>
      {pending ? (
        <AppText variant="heSmall" color="textSecondary" testID="account-sync-pending">
          {pending}
        </AppText>
      ) : null}
      {rejected > 0 ? (
        <View testID="account-sync-rejected" style={{ flexDirection: 'row', gap: theme.space.s2, alignItems: 'flex-start' }}>
          <View style={{ paddingTop: 2 }}>
            <Icon name="info" size={16} color="textSecondary" />
          </View>
          <View style={{ flex: 1, gap: theme.space.s1, alignItems: 'flex-start' }}>
            <AppText variant="heSmall" color="textSecondary" accessibilityLiveRegion="polite">
              {copy.sync.rejected(rejected)}
            </AppText>
            <Button
              testID="account-sync-rejected-ok"
              title={copy.sync.rejectedOk}
              variant="ghost"
              size="sm"
              onPress={() => void useAppStore.getState().acknowledgeRejected()}
            />
          </View>
        </View>
      ) : null}
      {status === 'upgrade' ? null : (
        <View style={{ alignItems: 'flex-start' }}>
          <Button
            testID="account-sync-now"
            title={copy.sync.now}
            variant="secondary"
            size="sm"
            loading={manual || status === 'syncing'}
            disabled={!online}
            onPress={() => void syncNow()}
          />
        </View>
      )}
    </Card>
  );
}
