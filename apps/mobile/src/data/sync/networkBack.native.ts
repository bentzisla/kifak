type Network = typeof import('expo-network');

/**
 * iOS and Android: calls `callback` when the device goes from offline to online (`expo-network`), the moment a sync that
 * could not reach the server is worth trying again. Returns the function that stops listening. The module is loaded on
 * first use; a build without it simply never fires, and syncing still happens on the other triggers. Never throws.
 *
 * "Online" is the same reading the content downloads use: connected, and not known to be without internet.
 */
export function onNetworkBack(callback: () => void): () => void {
  let subscription: { remove(): void } | undefined;
  try {
    const network = require('expo-network') as Network;
    const isOnline = (s: { isConnected?: boolean; isInternetReachable?: boolean }) => s.isConnected !== false && s.isInternetReachable !== false;
    let wasOnline: boolean | undefined;
    // An app that starts offline must also see the first "online" as a return.
    void network
      .getNetworkStateAsync()
      .then((state) => {
        wasOnline ??= isOnline(state);
      })
      .catch(() => undefined);
    subscription = network.addNetworkStateListener((state) => {
      const online = isOnline(state);
      const returned = online && wasOnline === false;
      wasOnline = online;
      if (returned) callback();
    });
  } catch {
    /* no network module in this build: the other triggers still sync */
  }
  return () => subscription?.remove();
}
