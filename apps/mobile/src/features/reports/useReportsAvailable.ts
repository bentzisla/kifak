import { accountAvailable, useAccountStore } from '../account';

/**
 * Only a signed-in learner can report (ADR 0011 §1). A guest, a signed-out or expired session, or a build without a backend
 * gets no entry point and nothing is built, queued or sent. The same signed-in test as the Friends screens.
 */
export function useReportsAvailable(): boolean {
  const status = useAccountStore((s) => s.status);
  const userId = useAccountStore((s) => s.user?.id ?? null);
  return accountAvailable && status === 'signed-in' && userId !== null;
}
