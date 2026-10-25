/*
 * The one account runtime of the app: reads `expo.extra` (app.json), wires the platform pieces (secure storage, the
 * web handoff, Google sign-out, cross-tab lock) into the pure modules, and exports the store and the token getter.
 * Importing this file creates the store; nothing runs until `useAccountStore.getState().init()` (root layout).
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { useAppStore } from '@/data';

import { createApiClient, type FetchLike } from './api';
import { createAuthStorage } from './authStorage';
import { accountConfigured, readAccountConfig } from './config';
import { signOutOfGoogle } from './google';
import { consumeAuthHandoff } from './handoff';
import { kv } from './kv';
import { createPendingInvite } from './pendingInvite';
import { createAccount } from './store';
import { createReportTransport } from './reportTransport';
import { createSyncTransport } from './syncTransport';

export const accountConfig = readAccountConfig(Constants.expoConfig?.extra, Platform.OS);
export const accountAvailable = accountConfigured(accountConfig);

/** `expo.extra.privacyPolicyUrl` (https only). Empty until the policy page exists: the account screen then shows no link. */
const rawPolicyUrl = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.['privacyPolicyUrl'];
export const privacyPolicyUrl = typeof rawPolicyUrl === 'string' && /^https:\/\//i.test(rawPolicyUrl.trim()) ? rawPolicyUrl.trim() : '';

export const authStorage = createAuthStorage(kv);

/** An invite link opened before the learner could use it (not onboarded, or signed out), kept on this device until they are signed in. */
export const pendingInvite = createPendingInvite(kv);

const sessionStore = (): Storage | undefined => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined; // blocked storage: the handoff cannot arrive, the learner just signs in again
  }
};

/** Web: tabs of one browser share the tokens, so a refresh must not run in two tabs at once. */
const webLocks = (): LockManager | undefined => {
  try {
    return typeof navigator !== 'undefined' ? navigator.locks : undefined;
  } catch {
    return undefined;
  }
};
const exclusive = async <T,>(run: () => Promise<T>): Promise<T> => {
  const locks = webLocks();
  return locks ? locks.request('account-auth-refresh', () => run()) : run();
};

const fetchJson: FetchLike = (url, init) => fetch(url, init);

const { useAccountStore, api } = createAccount({
  available: accountAvailable,
  makeApi: (onSessionLost) =>
    createApiClient({
      baseUrl: accountConfig.baseUrl,
      fetch: fetchJson,
      storage: authStorage,
      onSessionLost,
      exclusive: Platform.OS === 'web' ? exclusive : undefined,
    }),
  storage: authStorage,
  deviceLabel: Platform.OS,
  consumeHandoff: Platform.OS === 'web' ? () => consumeAuthHandoff(sessionStore()) : undefined,
  afterSignOut: signOutOfGoogle,
  // What an account change means for the learner's progress on this device lives in the data layer (src/data).
  data: {
    attach: (userId, { newSession }) => useAppStore.getState().attachAccount(userId, { newSession }),
    flush: async () => {
      // A backlog can take more than one run (a run stops after 20 requests); the sign-out's deadline bounds the loop.
      for (let run = 0; run < 5; run++) {
        const report = await useAppStore.getState().syncNow('sign-out');
        if (!report || report.complete || report.status !== 'ok') break;
      }
      await useAppStore.getState().refreshUnsynced();
      return useAppStore.getState().unsyncedCount;
    },
    detach: (opts) => useAppStore.getState().detachAccount(opts),
    deleted: (opts) => useAppStore.getState().accountDeleted(opts),
    expired: () => useAppStore.getState().suspendSync(),
  },
});

export { useAccountStore };

/** The API client (authenticated requests with the single-flight refresh), for the sync engine and friends screens. */
export const accountApi = api;

/**
 * A usable access token for code that calls the API itself (the future sync engine), or null when signed out, expired
 * or offline. Refreshes a token that is about to expire, through the same single-flight refresh as every other call.
 */
export const getAccessToken = (): Promise<string | null> => api.getAccessToken();

/** The sync engine's transport: POST /v1/sync through the API client above. The root layout hands it to the data layer (`setSyncTransport`). */
export const syncTransport = createSyncTransport(api);

/** POST /v1/problem-reports (ADR 0011) through the same client. The root layout hands it to the data layer (`setReportTransport`). */
export const reportTransport = createReportTransport(api);
