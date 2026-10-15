import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

/*
 * A best-effort "is the device online" for the account screens. Web: `navigator.onLine` and its events. Native:
 * `expo-network` (`addNetworkStateListener` plus one initial `getNetworkStateAsync`, like data/packs/network.native.ts);
 * until the first reading arrives, and when the module cannot be used, it reads as online and a request that fails
 * shows the network card. It is only an estimate: when this says online and a request still fails, the error states apply.
 */
type Network = typeof import('expo-network');

let nativeOnline = true;
const listeners = new Set<() => void>();
let nativeStarted = false;

function setNative(next: boolean): void {
  if (next === nativeOnline) return;
  nativeOnline = next;
  listeners.forEach((l) => l());
}

const reachable = (s: { isConnected?: boolean; isInternetReachable?: boolean }): boolean => s.isConnected !== false && s.isInternetReachable !== false;

/** Starts the native listener once, for the app's lifetime (one tiny subscription, shared by every `useOnline`). */
function startNative(): void {
  if (nativeStarted) return;
  nativeStarted = true;
  try {
    const network = require('expo-network') as Network;
    network.addNetworkStateListener((s) => setNative(reachable(s)));
    void network
      .getNetworkStateAsync()
      .then((s) => setNative(reachable(s)))
      .catch(() => undefined);
  } catch {
    // no network module in this build: stay "online"
  }
}

function subscribe(onChange: () => void): () => void {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return () => undefined;
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  }
  startNative();
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const snapshot = (): boolean => (Platform.OS === 'web' ? typeof navigator === 'undefined' || navigator.onLine !== false : nativeOnline);

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}
