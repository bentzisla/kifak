import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { useAppStore } from '@/data';

import { InfoCard } from './AccountParts';
import { accountNoticeOf, type AccountNoticeView } from './notice';
import { useAccountStore } from './runtime';

/**
 * The one-time notes about the account that arrive by themselves, not as the answer to a tap (docs/screens/account.md
 * §4): the account was deleted on another device, or the first sync after a sign-in brought the account's progress to
 * this device, or "remove from this device" kept progress that had not been sent (`accountNoticeOf`). The screen in focus when one arrives takes it: the flag is cleared at once, so the
 * note is shown once, and it stays on that screen until the screen loses focus. Shown on Learn and on /account.
 */
export function AccountNotice() {
  const focused = useIsFocused();
  const deletedElsewhere = useAccountStore((s) => s.deletedElsewhere);
  const keptOnSignOut = useAccountStore((s) => s.keptOnSignOut);
  const accountMerged = useAppStore((s) => s.accountMerged);
  const [shown, setShown] = useState<AccountNoticeView | null>(null);

  useEffect(() => {
    if (!focused) {
      setShown(null);
      return;
    }
    const next = accountNoticeOf({ deletedElsewhere, keptOnSignOut, accountMerged });
    if (!next) return;
    setShown(next);
    if (next.take === 'deletedElsewhere') useAccountStore.getState().clearDeletedElsewhere();
    else if (next.take === 'keptOnSignOut') useAccountStore.getState().clearKeptOnSignOut();
    else useAppStore.getState().clearAccountMerged();
  }, [focused, deletedElsewhere, keptOnSignOut, accountMerged]);

  return shown ? <InfoCard testID="account-notice" icon={shown.icon} body={shown.body} /> : null;
}
