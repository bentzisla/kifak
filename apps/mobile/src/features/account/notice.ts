/*
 * Which one-time account note a screen shows (docs/screens/account.md §4). Pure: `AccountNotice` reads the flags from
 * the two stores and clears the one it took.
 */
import { copy } from './copy';

export type AccountNoticeFlags = {
  /** `useAccountStore`: the account was deleted on another device; the app is a guest again with this device's progress. */
  deletedElsewhere: boolean;
  /** `useAccountStore`: "remove from this device" kept the progress, because part of it had not reached the account. */
  keptOnSignOut: boolean;
  /** `useAppStore`: the first sync after a sign-in brought the account's progress to this device. */
  accountMerged: boolean;
};

export type AccountNoticeView = { take: keyof AccountNoticeFlags; body: string; icon: 'info' | 'checkCircle' };

/** The note to show now, or null. A deleted account comes first: whatever was merged into it is gone with it. */
export function accountNoticeOf(flags: AccountNoticeFlags): AccountNoticeView | null {
  if (flags.deletedElsewhere) return { take: 'deletedElsewhere', body: copy.deletedElsewhere, icon: 'info' };
  if (flags.keptOnSignOut) return { take: 'keptOnSignOut', body: copy.keptOnSignOut, icon: 'info' };
  if (flags.accountMerged) return { take: 'accountMerged', body: copy.signInMerged, icon: 'checkCircle' };
  return null;
}
