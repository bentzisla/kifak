import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/*
 * A best-effort "is the device online" for the account screens. Web: `navigator.onLine` and its events. Native: always
 * true for now (no network module is installed): a request that fails shows the network card, and nothing is blocked
 * in advance. Swap in the shared `useOnline()` of the network work package when it lands (docs/screens/account.md §8).
 * It is only an estimate: when this says online and a request still fails, the error states apply.
 */
function subscribe(onChange: () => void): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => undefined;
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

const snapshot = (): boolean => (Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.onLine !== false : true);

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
