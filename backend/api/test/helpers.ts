import type { AuthResponse, SessionEvent, SyncRequest, SyncResponse } from "@app/sync-protocol";
import { SyncResponse as SyncResponseSchema } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { createLocalJWKSet, decodeJwt, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { expect } from "vitest";
import { createApp } from "../src/app";
import { uuidv7 } from "../src/lib/uuid";

export const CLIENT_ID = "test-web.apps.googleusercontent.com";
export const OTHER_CLIENT_ID = "test-android.apps.googleusercontent.com";

/** The fake "now" of the app under test: a Wednesday, so the Israeli week (Sunday start) began on 2026-10-11. */
export const T0 = Date.parse("2026-10-14T09:00:00.000Z");
export const DAY_MS = 24 * 60 * 60 * 1000;

// A locally generated key pair stands in for Google: nothing in the tests touches the network.
const googleKeys = await generateKeyPair("RS256", { extractable: true });
const attackerKeys = await generateKeyPair("RS256", { extractable: true });
const publicJwk: JWK = { ...(await exportJWK(googleKeys.publicKey)), kid: "test-key", alg: "RS256", use: "sig" };
export const testJwks = createLocalJWKSet({ keys: [publicJwk] });

let counter = 0;
/** A distinct value per call, so tests sharing one D1 never meet each other's rows or rate-limit buckets. */
export const unique = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${++counter}-${Math.random().toString(36).slice(2, 8)}`;

/** A client IP nobody used before in this run (10.x.y.z), so per-IP rate limits never leak between tests. */
export const nextIp = () => {
  const n = ++counter;
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
};

export type GoogleOverrides = Record<string, unknown>;

/**
 * Signs a Google-style ID token. `overrides` replace claims; a value of `undefined` removes the claim.
 * `signWith: "attacker"` signs with a key that is not in the JWKS.
 */
export async function googleToken(overrides: GoogleOverrides = {}, opts: { signWith?: "google" | "attacker"; kid?: string; nowMs?: number } = {}) {
  const iat = Math.floor((opts.nowMs ?? clock.ms) / 1000);
  const sub = unique("sub");
  const claims: Record<string, unknown> = {
    iss: "https://accounts.google.com",
    aud: CLIENT_ID,
    sub,
    email: `${sub}@example.com`,
    email_verified: true,
    name: "Test User",
    picture: "https://lh3.googleusercontent.com/a/test-avatar",
    iat,
    exp: iat + 3600,
    // Google's tokens carry a unique jti; without it two tokens for one account minted in the same second are the same string,
    // and the Worker accepts a token string only once (audit B11).
    jti: unique("jti"),
    ...overrides,
  };
  for (const [k, v] of Object.entries(claims)) if (v === undefined) delete claims[k];
  const key = opts.signWith === "attacker" ? attackerKeys.privateKey : googleKeys.privateKey;
  return new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: opts.kid ?? "test-key" }).sign(key);
}

export const clock = { ms: T0 };

/** The Worker's bindings for a test: the real D1, plus configured client ids (the repo's config has none). */
export const testEnv = (over: Record<string, unknown> = {}) =>
  ({ ...env, GOOGLE_CLIENT_IDS: `${CLIENT_ID},${OTHER_CLIENT_ID}`, ...over }) as typeof env;

export function makeApp(over: Parameters<typeof createApp>[0] = {}) {
  return createApp({ googleJwks: testJwks, now: () => new Date(clock.ms), ...over });
}

export type TestApp = ReturnType<typeof makeApp>;

/** A sync request body where `push` may hold deliberately invalid events. */
export type SyncBody = Omit<Partial<SyncRequest>, "push"> & { push?: unknown[] };

export type Call ={ status: number; headers: Headers; text: string; json: <T = any>() => T };

/** A small fetch-like client over `app.request`. Every call gets its own client IP unless one is given. */
export function client(app: TestApp = makeApp(), bindings = testEnv()) {
  async function call(path: string, init: RequestInit & { bearer?: string; ip?: string } = {}): Promise<Call> {
    const { bearer, ip, headers, ...rest } = init;
    const h = new Headers(headers);
    if (bearer) h.set("authorization", `Bearer ${bearer}`);
    h.set("cf-connecting-ip", ip ?? nextIp());
    const res = await app.request(path, { ...rest, headers: h }, bindings);
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, json: <T,>() => JSON.parse(text) as T };
  }
  const send = (method: string, path: string, body?: unknown, bearer?: string, ip?: string) =>
    call(path, {
      method,
      bearer,
      ip,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  /** Signs in with a fresh Google account (or the given token) and returns the tokens. */
  async function signIn(overrides: GoogleOverrides = {}, deviceLabel?: string) {
    const idToken = await googleToken(overrides);
    const res = await send("POST", "/v1/auth/google", { idToken, ...(deviceLabel ? { deviceLabel } : {}) });
    if (res.status !== 200) throw new Error(`sign-in failed with ${res.status}`);
    const auth = res.json<AuthResponse>();
    return { ...auth, idToken, bearer: auth.accessToken };
  }

  /** A second device of an account that is already signed in: same Google subject, a new auth session. */
  async function signInAgain(first: { idToken: string }) {
    const { sub, email } = decodeJwt(first.idToken);
    const idToken = await googleToken({ sub, email });
    const res = await send("POST", "/v1/auth/google", { idToken });
    if (res.status !== 200) throw new Error(`second sign-in failed with ${res.status}`);
    const auth = res.json<AuthResponse>();
    return { ...auth, idToken, bearer: auth.accessToken };
  }

  async function sync(bearer: string, body: SyncBody, expectStatus = 200) {
    const res = await send(
      "POST",
      "/v1/sync",
      { deviceId: "dev-1", schemaVersion: 1, cursor: null, push: [], ...body },
      bearer,
    );
    expect(res.status).toBe(expectStatus);
    return res;
  }

  /** A successful sync, parsed with the protocol's own response schema. */
  async function syncOk(bearer: string, body: SyncBody = {}): Promise<SyncResponse> {
    const res = await sync(bearer, body);
    return SyncResponseSchema.parse(res.json());
  }

  return { call, send, signIn, signInAgain, sync, syncOk, app, bindings };
}

export const isoOf = (day: string, time = "10:00:00.000Z") => `${day}T${time}`;

/** A valid session event on `localDay` (default: today in the test clock), created at 10:00 UTC that day. */
export function sessionEvent(over: Partial<SessionEvent> = {}): SessionEvent {
  const day = over.localDay ?? "2026-10-14";
  return {
    id: uuidv7(Date.parse(isoOf(day))),
    type: "session",
    createdAt: isoOf(day),
    sessionKind: "lesson",
    stepId: "lesson:u01.l1",
    completedStep: true,
    localDay: day,
    xp: 10,
    accuracy: 0.9,
    reviews: [{ itemId: "c.marhaba", grade: "good", at: isoOf(day), latencyMs: 900 }],
    ...over,
  };
}

export { uuidv7 };

/**
 * Wraps a D1 binding and adds up what D1 would bill for the statements that run through it: rows read and rows
 * written (index entries count), and the number of D1 calls (a batch is one call). `raw()` is re-run as `all()`
 * to get at the metadata, which is fine for measuring.
 */
export function meterD1(db: D1Database) {
  // maxParams: the most values bound to one statement (D1 allows 100).
  const total = { rowsRead: 0, rowsWritten: 0, calls: 0, maxParams: 0 };
  const UNWRAP = Symbol("unwrap");
  const add = (r: { meta: { rows_read?: number; rows_written?: number } }) => {
    total.rowsRead += r.meta.rows_read ?? 0;
    total.rowsWritten += r.meta.rows_written ?? 0;
  };
  const wrap = (s: D1PreparedStatement): D1PreparedStatement =>
    new Proxy(s, {
      get(target, p, recv) {
        if (p === UNWRAP) return target;
        if (p === "bind") {
          return (...a: unknown[]) => {
            total.maxParams = Math.max(total.maxParams, a.length);
            return wrap(target.bind(...a));
          };
        }
        if (p === "all" || p === "run") {
          return async () => {
            const r = await (target as any)[p]();
            add(r);
            total.calls++;
            return r;
          };
        }
        if (p === "raw") {
          return async () => {
            const r = await target.all();
            add(r);
            total.calls++;
            return r.results.map((o) => Object.values(o as object));
          };
        }
        return Reflect.get(target, p, recv);
      },
    });
  const binding = new Proxy(db, {
    get(target, p, recv) {
      if (p === "prepare") return (q: string) => wrap(target.prepare(q));
      if (p === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          const results = await target.batch(statements.map((s) => (s as any)[UNWRAP] ?? s));
          results.forEach(add);
          total.calls++;
          return results;
        };
      }
      return Reflect.get(target, p, recv);
    },
  });
  return { binding, total, reset: () => Object.assign(total, { rowsRead: 0, rowsWritten: 0, calls: 0, maxParams: 0 }) };
}

/** Row counts straight from D1, for assertions about what is (and is not) stored. */
export async function countRows(table: "events" | "auth_sessions" | "user_stats" | "account_prefs" | "users", userId: string) {
  const col = table === "users" ? "id" : "user_id";
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}
