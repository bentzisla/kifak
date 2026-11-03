/*
 * Whether Learn shows the quiet "not syncing" chip next to the streak (docs/screens/learn-path.md §2). Pure.
 *
 * Only for a learner who WAS signed in on this device: the active store still has an owner (`accountOwner`, kept
 * after a sign-out or an expired session, ADR 0007 §3) but the account is signed out or expired, so nothing is sent.
 * A guest who never signed in sees nothing (that is the first-lesson offer's job), and neither does a build without
 * accounts or a sign-in that is still running.
 */
import type { AccountStatus } from './store';

export type SyncHintInput = {
  /** `useAccountStore`: `init()` has read the saved session (before that the status is a placeholder). */
  initialized: boolean;
  status: AccountStatus;
  /** `useAppStore`: the account the active store belongs to, null for a guest store. */
  accountOwner: string | null;
};

export function showSyncHint({ initialized, status, accountOwner }: SyncHintInput): boolean {
  return initialized && accountOwner !== null && (status === 'signed-out' || status === 'expired');
}
