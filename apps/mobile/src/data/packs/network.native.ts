import type { Connection } from './connection';

type Network = typeof import('expo-network');

type NetworkState = { isConnected?: boolean; isInternetReachable?: boolean; type?: unknown };

const connectionOf = (network: Network, state: NetworkState): Connection => {
  if (state.isConnected === false || state.isInternetReachable === false) return 'offline';
  return state.type === network.NetworkStateType.WIFI || state.type === network.NetworkStateType.ETHERNET ? 'unmetered' : 'metered';
};

/**
 * The device's connection, from `expo-network`: no connection or no internet is `offline`, Wi-Fi and ethernet are
 * `unmetered`, everything else (mobile data, VPN, other, unknown) is `metered`, so an unclear connection never
 * spends the learner's data. The module is loaded on first use; a build without it, or an error reading the state,
 * reads as `metered` (downloads then wait for the learner's cellular choice instead of failing). Never throws.
 */
export async function getConnection(): Promise<Connection> {
  try {
    const network = require('expo-network') as Network;
    return connectionOf(network, await network.getNetworkStateAsync());
  } catch {
    return 'metered';
  }
}

/**
 * Calls `callback` with the new connection whenever it changes (offline to online, mobile data to Wi-Fi, ...), the
 * moment a download that waited for the network or for Wi-Fi may start. Returns the function that stops listening.
 * A build without the module never fires (the other triggers still download). Never throws.
 */
export function onConnectionChange(callback: (connection: Connection) => void): () => void {
  let subscription: { remove(): void } | undefined;
  try {
    const network = require('expo-network') as Network;
    let last: Connection | undefined;
    subscription = network.addNetworkStateListener((state) => {
      const next = connectionOf(network, state);
      if (next === last) return;
      last = next;
      callback(next);
    });
  } catch {
    /* no network module in this build */
  }
  return () => subscription?.remove();
}
