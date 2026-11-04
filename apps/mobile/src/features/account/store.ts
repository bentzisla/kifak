/*
 * The account store: who is signed in, and the actions of the account screens. A zustand store of its own
 * (separate from `useAppStore`, so the learning data layer never depends on accounts). Pure: the platform pieces
 * (API client, storage, the web handoff, the Google SDK sign-out) come in as `deps`, so it runs in unit tests.
 *
 * Accounts are optional. `unavailable` (no backend or no Google client id in this build) and `signed-out` change
 * nothing about learning, and nothing here ever waits for the network before the app is usable: `init()` reads only
 * local storage, and refreshes the profile in the background.
 *
 * The learner's data lives in the data layer (`src/data`), which never imports this feature: whatever must happen to
 * the local progress when the account changes (link the store to the account, stop syncing, remove it from the device)
 * goes through `deps.data`, called at the right moment of each action.
 */
import type { AuthResponse, PublicUser } from '@app/sync-protocol';
import { create } from 'zustand';

import { ApiRequestError, type ApiClient, type SessionLoss } from './api';
import type { AuthStorage } from './authStorage';

export type AccountStatus = 'unavailable' | 'signed-out' | 'signing-in' | 'signed-in' | 'expired';

/** The profile of the signed-in account. `email` is null until GET /v1/me has answered once. */
export type AccountUser = PublicUser & { email: string | null };

/**
 * `unverified`: Google says the account's email is not verified (the Worker's `email_not_verified`).
 * `misconfigured`: the Worker does not know the Google client this build signs in with (`unknown_client`): our problem.
 */
export type SignInFailure = 'cancelled' | 'network' | 'server' | 'google' | 'unverified' | 'misconfigured' | 'unavailable';
export type SignInResult = { ok: true } | { ok: false; reason: SignInFailure };
export type DeleteResult = 'ok' | 'network' | 'server' | 'expired' | 'unknown';
export type UpdateNameResult = 'ok' | 'invalid' | 'network' | 'server' | 'expired';
/**
 * `ok: false` only for "sign out and remove": some progress could not be sent to the account (offline, the server
 * busy, too slow), so nothing was done, the learner is still signed in and the progress is still on this device.
 * `unsent`: how many events are left, or null when that is not known (the store could not be read, the send hung).
 */
export type SignOutResult = { ok: true } | { ok: false; unsent: number | null };

export type AccountState = {
  status: AccountStatus;
  user: AccountUser | null;
  /** `init()` has read the local state. Screens wait for it, so the signed-out UI never flashes before a handoff. */
  initialized: boolean;
  /** The web redirect has just delivered a sign-in. The account screen shows its success note once. */
  justSignedIn: boolean;
  /** The account was deleted on another device: the app is a guest again, with this device's progress. */
  deletedElsewhere: boolean;

  /** Loads the saved session (no network), consumes a web sign-in handoff, refreshes the profile in the background. */
  init(): Promise<void>;
  /** Exchanges a Google ID token for a session. Never throws. */
  signInWithIdToken(idToken: string): Promise<SignInResult>;
  /**
   * Signs out: ends the session on the server (best effort), forgets the tokens and the cached profile. The progress
   * stays on this device and the learner keeps playing, unless `removeLocal`: then what has not been sent yet is sent
   * first (a few seconds at most) and the device's progress is removed, but ONLY when all of it reached the account.
   * Otherwise nothing happens (`{ ok: false }`): removing it would lose it (audit DATA-02).
   */
  signOut(opts?: { removeLocal?: boolean }): Promise<SignOutResult>;
  /**
   * DELETE /v1/me, then forgets the session. Needs the network. The progress on this device stays as guest progress,
   * unless `removeLocal`.
   */
  deleteAccount(opts?: { removeLocal?: boolean }): Promise<DeleteResult>;
  updateDisplayName(name: string): Promise<UpdateNameResult>;
  refreshMe(): Promise<void>;
  /** The screens call these once they have shown the one-time notes. */
  clearJustSignedIn(): void;
  clearDeletedElsewhere(): void;
};

export type AccountDeps = {
  /** Accounts are configured in this build (backend + Google client ids). Otherwise the status stays 'unavailable'. */
  available: boolean;
  /** Builds the API client; `onSessionLost` is what it calls when the server ends the session. */
  makeApi(onSessionLost: (reason: SessionLoss) => void): ApiClient;
  storage: Pick<AuthStorage, 'loadProfile' | 'saveProfile' | 'clearProfile'>;
  /** Short, not personal: 'android' | 'ios' | 'web'. Shown in the account's session list later. */
  deviceLabel?: string;
  /** Web: takes the sign-in result the redirect left in sessionStorage. */
  consumeHandoff?: () => AuthResponse | null;
  /** Native: also signs out of the Google SDK, so the next sign-in shows the account picker. */
  afterSignOut?: () => Promise<void>;
  /** What the account's changes mean for the learner's local progress (the data layer). Without it the account only holds the session. */
  data?: AccountDataHooks;
};

/** The data layer as the account store sees it. Every call is awaited where the order matters, and a rejection is only logged. */
export type AccountDataHooks = {
  /**
   * The learner is signed in as `userId` (the tokens are stored): link the local store to the account and start syncing.
   * `newSession`: the learner has just signed in, as opposed to an app start with the saved session.
   */
  attach(userId: string, opts: { newSession: boolean }): Promise<void>;
  /**
   * While the tokens still work: send what is not sent yet, for at most `deadlineMs`. Resolves with the number of events
   * still unsent (0: the account has everything). May reject when the store cannot be read (counted as unsent).
   */
  flush(deadlineMs: number): Promise<number>;
  /** Signed out: stop syncing; `removeLocal` also removes the progress from this device. */
  detach(opts: { removeLocal: boolean }): Promise<void>;
  /** The account was deleted: stop syncing; the progress stays as guest progress unless `removeLocal`. */
  deleted(opts: { removeLocal: boolean }): Promise<void>;
  /** The server ended the session: stop syncing, keep everything. */
  expired(): void;
};

const SIGN_OUT_DEADLINE_MS = 6_000;
/** The flush gets this much longer than its own deadline before it counts as hung. */
const FLUSH_GRACE_MS = 1_000;

const kindOf = (e: unknown) => (e instanceof ApiRequestError ? e.kind : null);

function sleep(ms: number): { promise: Promise<void>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

const withUser = (u: PublicUser, email: string | null): AccountUser => ({ ...u, email });
const publicPart = (u: AccountUser): PublicUser => ({
  id: u.id,
  displayName: u.displayName,
  handle: u.handle,
  avatarUrl: u.avatarUrl,
  createdAt: u.createdAt,
});

export function createAccount(deps: AccountDeps) {
  /** A sign-out is running: the server ending the session meanwhile is part of it, not an "expired" notice. */
  let signingOut = false;
  /** A DELETE of this app run failed without an answer. If the session is then gone, our own request probably did it. */
  let deleteMayHaveRun = false;
  let initPromise: Promise<void> | null = null;

  const api = deps.makeApi((reason) => {
    if (!signingOut) onSessionLost(reason);
  });

  /** Runs a hook of the data layer; its failure is the data layer's problem, never the account's (and never logged with details: they are personal). */
  const dataCall = async (what: string, run: (data: AccountDataHooks) => Promise<void> | void): Promise<void> => {
    if (!deps.data) return;
    try {
      await run(deps.data);
    } catch {
      console.warn(`[account] the local progress could not follow: ${what}`);
    }
  };

  /** The data layer's flush before "remove": the events left unsent, or null when that is not known (it failed or hung). */
  const flushBeforeRemove = async (): Promise<number | null> => {
    if (!deps.data) return 0; // no local progress to lose
    const hung = sleep(SIGN_OUT_DEADLINE_MS + FLUSH_GRACE_MS);
    try {
      return await Promise.race([deps.data.flush(SIGN_OUT_DEADLINE_MS), hung.promise.then(() => null)]);
    } catch {
      console.warn('[account] the local progress could not be sent before removing it');
      return null;
    } finally {
      hung.cancel();
    }
  };

  const useAccountStore = create<AccountState>()((set, get) => {
    /** Keeps the cached profile (for showing the account offline) in step with the state. Failures are harmless. */
    const cacheProfile = (user: AccountUser, expired = false) =>
      deps.storage.saveProfile({ user: publicPart(user), email: user.email, expired }).catch(() => undefined);

    const forgetEverything = async () => {
      await api.forget();
      await deps.storage.clearProfile().catch(() => undefined);
      await deps.afterSignOut?.().catch(() => undefined);
    };

    return {
      status: 'signed-out',
      user: null,
      initialized: false,
      justSignedIn: false,
      deletedElsewhere: false,

      init() {
        initPromise ??= (async () => {
          if (!deps.available) {
            set({ status: 'unavailable', initialized: true });
            return;
          }
          // A web sign-in that just came back from Google: adopt it before anything else is shown.
          const handoff = deps.consumeHandoff?.() ?? null;
          if (handoff) {
            await api.adopt(handoff);
            await dataCall('sign-in', (d) => d.attach(handoff.user.id, { newSession: true }));
            const user = withUser(handoff.user, null);
            await cacheProfile(user);
            set({ status: 'signed-in', user, initialized: true, justSignedIn: true, deletedElsewhere: false });
            void get().refreshMe();
            return;
          }

          const [tokens, profile] = await Promise.all([api.init(), deps.storage.loadProfile().catch(() => null)]);
          if (tokens) {
            await dataCall('start', (d) => d.attach(tokens.userId, { newSession: false }));
            const cached = profile && profile.user.id === tokens.userId ? withUser(profile.user, profile.email) : null;
            const user = cached ?? withUser({ id: tokens.userId, displayName: '', handle: null, avatarUrl: null, createdAt: '' }, null);
            set({ status: 'signed-in', user, initialized: true });
            void get().refreshMe();
          } else if (profile?.expired) {
            set({ status: 'expired', user: withUser(profile.user, profile.email), initialized: true });
          } else {
            set({ status: 'signed-out', user: null, initialized: true });
          }
        })();
        return initPromise;
      },

      async signInWithIdToken(idToken) {
        const before = get().status;
        if (before === 'unavailable') return { ok: false, reason: 'unavailable' };
        if (before === 'signing-in' || before === 'signed-in') return { ok: true };
        set({ status: 'signing-in' });
        try {
          const auth = await api.signInWithGoogle(idToken, deps.deviceLabel);
          await dataCall('sign-in', (d) => d.attach(auth.user.id, { newSession: true }));
          const user = withUser(auth.user, null);
          await cacheProfile(user);
          set({ status: 'signed-in', user, justSignedIn: false, deletedElsewhere: false });
          void get().refreshMe();
          return { ok: true };
        } catch (e) {
          set({ status: before });
          const kind = kindOf(e);
          if (kind === 'network' || kind === 'timeout') return { ok: false, reason: 'network' };
          if (kind === 'unauthorized' && e instanceof ApiRequestError && e.code === 'email_not_verified') return { ok: false, reason: 'unverified' };
          if (kind === 'unauthorized' && e instanceof ApiRequestError && e.code === 'unknown_client') return { ok: false, reason: 'misconfigured' };
          if (kind === 'unauthorized' || kind === 'client') return { ok: false, reason: 'google' };
          return { ok: false, reason: 'server' };
        }
      },

      async signOut({ removeLocal = false } = {}) {
        signingOut = true;
        try {
          // Progress that is about to be removed from this device is sent first, while the session still works. What
          // cannot be sent (offline, a server that says "not yet", slow) is not removed: the learner stays signed in
          // and decides again (the modal says so).
          if (removeLocal) {
            const unsent = await flushBeforeRemove();
            if (unsent !== 0) return { ok: false, unsent };
          }
          // Ends the session on the server so a copied refresh token stops working, but never holds the learner up
          // for long: offline or slow, the device forgets the session anyway.
          const deadline = sleep(SIGN_OUT_DEADLINE_MS);
          await Promise.race([api.logout(), deadline.promise]);
          deadline.cancel();
          await forgetEverything();
          await dataCall('sign-out', (d) => d.detach({ removeLocal }));
          set({ status: 'signed-out', user: null, justSignedIn: false });
          return { ok: true };
        } finally {
          signingOut = false;
        }
      },

      async deleteAccount({ removeLocal = false } = {}) {
        const { status } = get();
        if (status !== 'signed-in') return 'expired';
        try {
          await api.deleteMe();
        } catch (e) {
          const kind = kindOf(e);
          if (kind === 'session-lost' || kind === 'signed-out') {
            // The server no longer knows this session. That is "the account is already gone" only if our own earlier
            // attempt is what deleted it; otherwise (revoked or expired session) nothing was deleted and the learner
            // must sign in again to delete: claiming success here would tell them their data is gone when it is not.
            if (deleteMayHaveRun) {
              await forgetEverything();
              await dataCall('delete', (d) => d.deleted({ removeLocal }));
              set({ status: 'signed-out', user: null });
              return 'ok';
            }
            return 'expired';
          }
          if (kind === 'network') {
            deleteMayHaveRun = true;
            return 'network';
          }
          if (kind === 'server') {
            deleteMayHaveRun = true;
            return 'server';
          }
          deleteMayHaveRun = true;
          return 'unknown'; // timeout, an unusable answer, a second 401: we cannot tell whether it went through
        }
        deleteMayHaveRun = false;
        await forgetEverything();
        await dataCall('delete', (d) => d.deleted({ removeLocal }));
        set({ status: 'signed-out', user: null, justSignedIn: false });
        return 'ok';
      },

      async updateDisplayName(name) {
        const trimmed = name.trim();
        if (!trimmed || trimmed.length > 40) return 'invalid';
        try {
          const me = await api.updateMe({ displayName: trimmed });
          if (get().status === 'signed-in' && api.currentUserId() === me.id) {
            const user = withUser(me, me.email);
            set({ user });
            void cacheProfile(user);
          }
          return 'ok';
        } catch (e) {
          const kind = kindOf(e);
          if (kind === 'network' || kind === 'timeout') return 'network';
          if (kind === 'session-lost' || kind === 'signed-out') return 'expired';
          return kind === 'client' ? 'invalid' : 'server';
        }
      },

      async refreshMe() {
        if (!api.hasSession()) return;
        try {
          const me = await api.me();
          // The learner may have signed out (or in as someone else) while this was on the wire.
          if (get().status !== 'signed-in' || api.currentUserId() !== me.id) return;
          const user = withUser(me, me.email);
          set({ user });
          void cacheProfile(user);
        } catch {
          /* offline or a server hiccup: the cached profile stays on screen. A refused session is handled by the API client. */
        }
      },

      clearJustSignedIn() {
        if (get().justSignedIn) set({ justSignedIn: false });
      },
      clearDeletedElsewhere() {
        if (get().deletedElsewhere) set({ deletedElsewhere: false });
      },
    };
  });

  function onSessionLost(reason: SessionLoss) {
    const { user } = useAccountStore.getState();
    if (reason === 'deleted') {
      void deps.storage.clearProfile().catch(() => undefined);
      void dataCall('deleted elsewhere', (d) => d.deleted({ removeLocal: false }));
      useAccountStore.setState({ status: 'signed-out', user: null, deletedElsewhere: true });
      return;
    }
    // The tokens are already gone. The account card now asks the learner to sign in again; learning goes on.
    void dataCall('expired', (d) => d.expired());
    useAccountStore.setState({ status: 'expired' });
    if (user) void deps.storage.saveProfile({ user: publicPart(user), email: user.email, expired: true }).catch(() => undefined);
  }

  return { useAccountStore, api };
}
