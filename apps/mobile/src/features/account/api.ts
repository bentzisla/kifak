/*
 * The app's client of the backend's auth and account endpoints (ADR 0007 §1, backend/api/README.md). Pure: `fetch`,
 * the clock and the storage are passed in, so the rules below are unit-tested with a fake fetch.
 *
 * The rules that matter, because the backend ends a session that misuses its refresh token:
 *
 * - Requests carry `Authorization: Bearer <access token>`. On a 401 the client refreshes ONCE and retries once.
 * - The refresh is SINGLE-FLIGHT per device: while one refresh is in flight every other request that needs one waits
 *   for that same promise, and the new tokens are written to storage BEFORE any waiter resumes. (The backend rotates
 *   the refresh token on every use and treats a second use of an old one as theft: it revokes the session.) A
 *   request whose 401 arrives after someone else already refreshed simply retries with the newer token.
 * - A refresh that the server REFUSES (`invalid_refresh`, `refresh_reused`: HTTP 401) ends the session on this
 *   device: the tokens are deleted and `onSessionLost('expired')` fires. The learner's local data is not touched
 *   here. A refresh that merely FAILS (offline, timeout, 5xx, 429) keeps the tokens and tries again next time.
 * - Every change of the stored session (sign-in, sign-out, a refresh result) goes through one ordered write queue
 *   and carries a "generation": a refresh that was in flight when the learner signed out or in again is discarded
 *   instead of resurrecting the old session.
 * - A request can name the user it is FOR (`userId`, the sync): it is refused (`signed-out`) when the session on this device
 *   is a different user's now, also after a refresh or a 401 (another sign-in can have happened while it waited), so the
 *   events of one account's store never go out with another account's token (security review F15).
 * - No token, email or name is ever put in an error or a log line: errors carry a kind, a status, a code and (429 only)
 *   how long the server asked to wait.
 */
import { ApiError, AuthResponse, MeResponse, type UpdateMeRequest } from '@app/sync-protocol';

import type { AuthStorage, StoredTokens } from './authStorage';

export type ApiErrorKind =
  /** fetch failed (offline, DNS, connection reset). */
  | 'network'
  /** No answer within the timeout. */
  | 'timeout'
  /** 5xx, 429 or an answer we cannot use. */
  | 'server'
  /** A 4xx that is not a 401: the request itself was refused. */
  | 'client'
  /** 401 and it stayed 401 (also: the Google token was refused on sign-in). */
  | 'unauthorized'
  /** An authenticated call with no session on this device. */
  | 'signed-out'
  /** The session ended (refresh refused). The tokens are gone. */
  | 'session-lost'
  /** A 2xx whose body is not the documented shape. */
  | 'bad-response';

/** Never contains a token, an email or a name: only what is safe to log. `retryAfterMs`: the server's `Retry-After` of a 429. */
export class ApiRequestError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status: number | null = null,
    readonly code: string | null = null,
    readonly retryAfterMs: number | null = null,
  ) {
    super(`api:${kind}${status === null ? '' : `:${status}`}${code === null ? '' : `:${code}`}`);
    this.name = 'ApiRequestError';
  }
}

export type SessionLoss = 'expired' | 'deleted';

type Parser<T> = { safeParse(value: unknown): { success: true; data: T } | { success: false } };

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal; credentials?: 'omit' },
) => Promise<{ status: number; ok: boolean; text(): Promise<string>; headers?: { get(name: string): string | null } }>;

export type ApiClientOptions = {
  /** Origin of the API without a trailing slash; '' means same origin (web). */
  baseUrl: string;
  fetch: FetchLike;
  storage: Pick<AuthStorage, 'loadTokens' | 'saveTokens' | 'clearTokens'>;
  /** ms since the epoch. */
  now?: () => number;
  /** Per request, default 15 s. */
  timeoutMs?: number;
  /** Called after the stored session was dropped because the server refused the refresh token (or the account is gone). */
  onSessionLost?: (reason: SessionLoss) => void;
  /**
   * Runs a refresh while no other context of this device refreshes (web: `navigator.locks`, so two tabs sharing one
   * localStorage never present the same refresh token). Native has one JS context, so the default just runs it.
   */
  exclusive?: <T>(run: () => Promise<T>) => Promise<T>;
};

export const DEFAULT_TIMEOUT_MS = 15_000;
/** `getAccessToken()` refreshes a token that expires within this window (the clock of the device is only a hint). */
const REFRESH_SKEW_MS = 60_000;

/** The two codes with which POST /v1/auth/refresh says "this session is over" (backend/api/src/routes/auth.ts). */
const REFUSED_REFRESH = new Set(['invalid_refresh', 'refresh_reused']);

type Reply = { status: number; ok: boolean; json: unknown; retryAfterMs: number | null };

/** `Retry-After` in whole seconds (the Worker's form) as milliseconds; anything else (a date, junk, none) is null. */
export function retryAfterMsOf(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !/^\d{1,6}$/.test(value.trim())) return null;
  return Number(value.trim()) * 1000;
}

export type ApiClient = ReturnType<typeof createApiClient>;

export function createApiClient(opts: ApiClientOptions) {
  const now = opts.now ?? Date.now;
  const exclusive = opts.exclusive ?? (<T,>(run: () => Promise<T>) => run());
  const defaultTimeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  /** The session of this device, in memory. Loaded by `init()`, changed only by the functions below. */
  let tokens: StoredTokens | null = null;
  /** Bumped by every sign-in, sign-out and session loss. A refresh from an older generation is discarded. */
  let generation = 0;
  let refreshing: { gen: number; promise: Promise<string> } | null = null;

  // --- ordered, generation-checked writes -----------------------------------------------------------------------
  let queue: Promise<unknown> = Promise.resolve();
  /** Runs `op` after every earlier write, unless the session changed since `gen` (then the write is stale: skipped). */
  function write(gen: number, op: () => Promise<void>): Promise<void> {
    const run = queue.then(() => (gen === generation ? op() : undefined));
    queue = run.catch(() => undefined);
    return run as Promise<void>;
  }
  /** One retry: a write that fails twice is given up, and the session then lives in memory until the app closes. */
  async function saveTokens(gen: number, next: StoredTokens): Promise<void> {
    try {
      await write(gen, async () => {
        try {
          await opts.storage.saveTokens(next);
        } catch {
          await opts.storage.saveTokens(next);
        }
      });
    } catch {
      console.warn('[account] the session could not be saved on this device');
    }
  }
  async function clearStoredTokens(gen: number): Promise<void> {
    try {
      await write(gen, () => opts.storage.clearTokens());
    } catch {
      console.warn('[account] the session could not be removed from this device');
    }
  }

  // --- one HTTP round trip ----------------------------------------------------------------------------------------
  async function send(
    method: string,
    path: string,
    o: { body?: unknown; bearer?: string | null; timeoutMs?: number } = {},
  ): Promise<Reply> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, o.timeoutMs ?? defaultTimeout);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (o.body !== undefined) headers['Content-Type'] = 'application/json';
      if (o.bearer) headers['Authorization'] = `Bearer ${o.bearer}`;
      const res = await opts.fetch(`${opts.baseUrl}${path}`, {
        method,
        headers,
        body: o.body === undefined ? undefined : JSON.stringify(o.body),
        signal: controller.signal,
        credentials: 'omit',
      });
      const text = await res.text(); // inside the timer: a body that stalls times out too
      let json: unknown = null;
      if (text) {
        try {
          json = JSON.parse(text);
        } catch {
          json = undefined; // not JSON: judged by the status alone
        }
      }
      let retryAfterMs: number | null = null;
      if (res.status === 429) {
        try {
          retryAfterMs = retryAfterMsOf(res.headers?.get('retry-after'));
        } catch {
          /* a header that cannot be read is no header */
        }
      }
      return { status: res.status, ok: res.ok, json, retryAfterMs };
    } catch {
      throw new ApiRequestError(timedOut ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  function failure(reply: Reply): ApiRequestError {
    const parsed = ApiError.safeParse(reply.json);
    const code = parsed.success ? parsed.data.error.code : null;
    if (reply.status === 401) return new ApiRequestError('unauthorized', 401, code);
    if (reply.status === 429) return new ApiRequestError('server', reply.status, code, reply.retryAfterMs);
    if (reply.status >= 500) return new ApiRequestError('server', reply.status, code);
    return new ApiRequestError('client', reply.status, code);
  }

  function parse<T>(schema: Parser<T>, reply: Reply): T {
    if (!reply.ok) throw failure(reply);
    const parsed = schema.safeParse(reply.json);
    if (!parsed.success) throw new ApiRequestError('bad-response', reply.status);
    return parsed.data;
  }

  // --- the session ------------------------------------------------------------------------------------------------
  const tokensOf = (auth: AuthResponse): StoredTokens => ({
    accessToken: auth.accessToken,
    accessTokenExpiresAt: auth.accessTokenExpiresAt,
    refreshToken: auth.refreshToken,
    userId: auth.user.id,
  });

  /** Makes `auth` the session of this device (sign-in, or the web handoff). Supersedes any refresh in flight. */
  async function adopt(auth: AuthResponse): Promise<void> {
    const gen = ++generation;
    const next = tokensOf(auth);
    tokens = next;
    await saveTokens(gen, next);
  }

  /** Forgets the session on this device (sign-out, deleted account, expiry). */
  async function forget(): Promise<void> {
    const gen = ++generation;
    tokens = null;
    await clearStoredTokens(gen);
  }

  async function dropSession(gen: number, reason: SessionLoss): Promise<void> {
    if (gen !== generation) return; // the learner already signed out or in again: nothing to drop
    await forget();
    opts.onSessionLost?.(reason);
  }

  /**
   * The single-flight refresh. `stale` is the access token the caller just got a 401 for: when the session already
   * holds a newer one, somebody else refreshed in the meantime and that token is used without another round trip.
   */
  function refreshTokens(stale: string | null): Promise<string> {
    const current = tokens;
    if (!current) return Promise.reject(new ApiRequestError('signed-out'));
    if (stale !== null && current.accessToken !== stale) return Promise.resolve(current.accessToken);
    if (refreshing && refreshing.gen === generation) return refreshing.promise;

    const gen = generation;
    const promise = exclusive(async (): Promise<string> => {
      // Waiting for the lock can take a while: the learner may have signed out (or in as someone else) meanwhile.
      if (gen !== generation) throw new ApiRequestError('session-lost', null, 'superseded');
      // Another tab of the web app (another context with the same storage) may have refreshed while this one waited
      // for the lock: its tokens are in storage already, and presenting our older refresh token would look like theft.
      // "Newer" is judged by the access token's expiry (every refresh issues a later one), so a stale value left in
      // storage after a failed write is never mistaken for another tab's work.
      const stored = await opts.storage.loadTokens().catch(() => null);
      if (stored && stored.userId === current.userId && Date.parse(stored.accessTokenExpiresAt) > Date.parse(current.accessTokenExpiresAt)) {
        if (gen !== generation) throw new ApiRequestError('session-lost', null, 'superseded');
        tokens = stored;
        return stored.accessToken;
      }
      const reply = await send('POST', '/v1/auth/refresh', { body: { refreshToken: current.refreshToken } });
      if (!reply.ok) {
        const err = failure(reply);
        // Only the server's own verdicts end the session. Any other failure (offline, 5xx, 429, or a 401 that does not
        // come from the API, such as a captive portal) keeps the tokens and is tried again next time.
        const verdict = err.code === 'account_deleted' ? 'deleted' : REFUSED_REFRESH.has(err.code ?? '') ? 'expired' : null;
        if (verdict !== null) {
          await dropSession(gen, verdict);
          throw new ApiRequestError('session-lost', err.status, err.code);
        }
        throw err;
      }
      const auth = parse(AuthResponse, reply);
      if (gen !== generation) throw new ApiRequestError('session-lost', null, 'superseded');
      const next = tokensOf(auth);
      // Stored BEFORE anyone resumes: the old refresh token is dead from the server's side the moment it answered.
      await saveTokens(gen, next);
      if (gen !== generation) throw new ApiRequestError('session-lost', null, 'superseded');
      tokens = next;
      return next.accessToken;
    });
    const entry = { gen, promise };
    refreshing = entry;
    const clear = () => {
      if (refreshing === entry) refreshing = null;
    };
    promise.then(clear, clear);
    return promise;
  }

  // --- requests ---------------------------------------------------------------------------------------------------
  /** `userId`: the user this request is for. It is refused with `signed-out` when the session is anyone else's (see the top). */
  type RequestOptions<T> = { body?: unknown; schema?: Parser<T>; timeoutMs?: number; userId?: string };

  /** The session on this device is not the user the request was made for (or there is none). */
  const notForThisUser = (o: { userId?: string }): boolean => o.userId !== undefined && tokens?.userId !== o.userId;

  /** An authenticated call: 401 -> one (single-flight) refresh -> one retry. */
  async function request<T = void>(method: string, path: string, o: RequestOptions<T> = {}): Promise<T> {
    const used = tokens?.accessToken ?? null;
    if (used === null || notForThisUser(o)) throw new ApiRequestError('signed-out');
    let reply = await send(method, path, { body: o.body, bearer: used, timeoutMs: o.timeoutMs });
    if (reply.status === 401) {
      const fresh = await refreshTokens(used);
      // The refresh can hand back the token of whoever signed in while this request waited (see `refreshTokens`): not ours to use.
      if (notForThisUser(o)) throw new ApiRequestError('signed-out');
      reply = await send(method, path, { body: o.body, bearer: fresh, timeoutMs: o.timeoutMs });
    }
    if (o.schema) return parse(o.schema, reply);
    if (!reply.ok) throw failure(reply);
    return undefined as T;
  }

  /** Not authenticated (sign-in). */
  async function publicRequest<T>(method: string, path: string, o: RequestOptions<T> & { schema: Parser<T> }): Promise<T> {
    return parse(o.schema, await send(method, path, { body: o.body, timeoutMs: o.timeoutMs }));
  }

  return {
    /** Loads the stored session into memory. Call once at start. */
    async init(): Promise<StoredTokens | null> {
      tokens = await opts.storage.loadTokens();
      return tokens;
    },
    hasSession: (): boolean => tokens !== null,
    currentUserId: (): string | null => tokens?.userId ?? null,

    /** POST /v1/auth/google. The tokens are stored before this resolves. */
    async signInWithGoogle(idToken: string, deviceLabel?: string): Promise<AuthResponse> {
      const auth = await publicRequest('POST', '/v1/auth/google', {
        body: deviceLabel ? { idToken, deviceLabel } : { idToken },
        schema: AuthResponse,
      });
      await adopt(auth);
      return auth;
    },
    /** Adopts a sign-in result that arrived another way (the web redirect handoff). */
    adopt,
    forget,

    me: async () => (await request('GET', '/v1/me', { schema: MeResponse })).user,
    updateMe: async (patch: UpdateMeRequest) => (await request('PATCH', '/v1/me', { body: patch, schema: MeResponse })).user,
    /** DELETE /v1/me. The caller forgets the session when this resolves. */
    deleteMe: () => request('DELETE', '/v1/me'),
    /** Best effort: ends the session on the server so a stolen refresh token stops working. Never throws. */
    async logout(): Promise<void> {
      if (!tokens) return;
      try {
        await request('POST', '/v1/auth/logout', { timeoutMs: 5_000 });
      } catch {
        /* offline or already dead: the device forgets the session either way */
      }
    },

    request,
    refreshTokens,

    /**
     * A usable access token for other code that calls the API itself (the sync engine), or null when there is no
     * session or it could not be refreshed right now. Refreshes (single-flight) a token that is about to expire.
     */
    async getAccessToken(): Promise<string | null> {
      const t = tokens;
      if (!t) return null;
      const expiresAt = Date.parse(t.accessTokenExpiresAt);
      if (Number.isFinite(expiresAt) && expiresAt - now() > REFRESH_SKEW_MS) return t.accessToken;
      try {
        return await refreshTokens(t.accessToken);
      } catch {
        return null;
      }
    },
  };
}
