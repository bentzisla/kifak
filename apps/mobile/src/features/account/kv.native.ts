import * as SecureStore from 'expo-secure-store';

import type { KeyValueStore } from './authStorage';

/**
 * Tokens and the cached profile live in the platform's secure store (iOS Keychain, Android Keystore-backed storage).
 * `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: readable by a background sync once the phone has been unlocked after boot,
 * and never copied to another device by a backup (a copied refresh token would look like theft to the backend).
 */
const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };

export const kv: KeyValueStore = {
  get: (key) => SecureStore.getItemAsync(key, options),
  set: (key, value) => SecureStore.setItemAsync(key, value, options),
  remove: (key) => SecureStore.deleteItemAsync(key, options),
};
