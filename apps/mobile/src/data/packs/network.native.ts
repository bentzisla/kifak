import type { Connection } from './connection';

type Network = typeof import('expo-network');

/**
 * The device's connection, from `expo-network`: no connection or no internet is `offline`, Wi-Fi and ethernet are
 * `unmetered`, everything else (mobile data, VPN, other, unknown) is `metered`, so an unclear connection never
 * spends the learner's data. The module is loaded on first use; a build without it, or an error reading the state,
 * reads as `metered` (downloads then wait for the learner's cellular choice instead of failing). Never throws.
 */
export async function getConnection(): Promise<Connection> {
  try {
    const network = require('expo-network') as Network;
    const state = await network.getNetworkStateAsync();
    if (state.isConnected === false || state.isInternetReachable === false) return 'offline';
    return state.type === network.NetworkStateType.WIFI || state.type === network.NetworkStateType.ETHERNET ? 'unmetered' : 'metered';
  } catch {
    return 'metered';
  }
}
