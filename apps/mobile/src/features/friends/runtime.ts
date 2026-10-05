/*
 * The one Friends runtime of the app: wires the pure store to the account's API client (bearer token, single-flight
 * refresh), the platform's offline cache and the account store. Importing this file creates the store; nothing is
 * fetched until a friends screen enters it (so a guest, or a learner who never opens Friends, makes no request).
 */
import { accountApi, accountAvailable, useAccountStore } from '../account';
import { createFriendsApi } from './api';
import { cacheStorage } from './cacheStorage';
import { bindFriendsToAccount } from './session';
import { createFriendsStore } from './store';

export { accountAvailable };

export const useFriendsStore = createFriendsStore({
  api: createFriendsApi(accountApi.request),
  cache: cacheStorage,
  now: () => Date.now(),
  // A new handle: the account's own profile (Profile, the account screen) shows it without another request.
  onMe: (me) =>
    useAccountStore.setState((s) =>
      s.user && s.user.id === me.id
        ? { user: { ...s.user, displayName: me.displayName, handle: me.handle, avatarUrl: me.avatarUrl, email: me.email } }
        : s,
    ),
});

bindFriendsToAccount(useAccountStore, useFriendsStore);
