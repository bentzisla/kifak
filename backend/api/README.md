# @app/api

The backend of the app: one Cloudflare Worker (Hono router, Drizzle on D1) that serves the API under `/v1/*` and, as static assets of the same origin, the web app and content packs. Decisions are in [ADR 0007](../../docs/adr/0007-accounts-backend-sync-friends.md) and [the plan, section 3](../../docs/plans/2026-10-next-level.md).

It has Sign in with Google, the sync endpoint, the profile endpoints and the account deletion page. It also serves the web app at `/` and the content packs at `/content/`. Friends come in a later work package. The wire format shared with the app lives in `packages/sync-protocol`.

```
src/index.ts          the deployed Worker: createApp() with the real dependencies
src/app.ts            createApp(deps): request id, /v1 router, /account, asset fallthrough, error handler
src/deps.ts           AppDeps (Google key set, clock): what tests replace; defaultDeps() is production
src/routes/v1.ts      everything under /v1 (mount new routers above the 404 catch-all)
src/routes/auth.ts    /v1/auth/google, /refresh, /logout
src/routes/me.ts      /v1/me (GET, PATCH, DELETE)
src/routes/sync.ts    /v1/sync
src/routes/account.ts GET /account/delete (static Hebrew/English page)
src/auth/             gate.ts (the auth middleware), google.ts (ID token check), tokens.ts (access/refresh tokens), view.ts
src/sync/             screen.ts (per-event checks), plan.ts (duplicates, caps, quota), activity.ts + stats.ts (user_stats), limits.ts
src/lib/              rate limiter, bounded body reader, uuidv7, text helpers
src/http.ts           apiError() and the error handler (never leaks stack traces or personal data)
src/env.ts            Env: the bindings (DB, ASSETS, GOOGLE_CLIENT_IDS, APP_ORIGIN, JWT_SECRET)
src/db/schema.ts      Drizzle tables; migrations/*.sql are the hand-written twins, keep them in step
src/db/client.ts      db(env): the only D1-specific file besides env.ts
scripts/assemble-public.mjs   builds the static assets dir (see "Static assets" below)
public-placeholder/   the page served at / when there is no web export yet
dist-public/          the assembled static assets (build artefact, git-ignored)
```

## Endpoints

Every non-2xx body is `{"error": {"code", "message"}}` (`ApiError`). Everything under `/v1` needs `Authorization: Bearer <access token>` **except** `GET /v1/health`, `POST /v1/auth/google` and `POST /v1/auth/refresh` (the list is `PUBLIC_ROUTES` in `src/auth/gate.ts`; a route that is not on it is private by default, unknown paths included).

| Route | Body → response |
|---|---|
| `POST /v1/auth/google` | `GoogleAuthRequest {idToken, deviceLabel?}` → `AuthResponse {accessToken, accessTokenExpiresAt, refreshToken, user}`. 401 `invalid_token`; 503 `auth_not_configured` (no client ids or no `JWT_SECRET`), `auth_unavailable` (Google's keys unreachable) |
| `POST /v1/auth/refresh` | `RefreshRequest {refreshToken}` → `AuthResponse` (the refresh token is rotated). 401 `invalid_refresh`, `refresh_reused` (the previous token was replayed: the session is revoked) |
| `POST /v1/auth/logout` | none → 204; revokes the session of the access token |
| `GET /v1/me` | → `MeResponse` |
| `PATCH /v1/me` | `{displayName?}` (1 to 40, trimmed) → `MeResponse` |
| `DELETE /v1/me` | → 204; deletes the user row, the foreign keys cascade to events, sessions, prefs and stats |
| `POST /v1/sync` | `SyncRequest` (`{deviceId, schemaVersion, cursor, push[≤200], clientStats?}`) → `SyncResponse` (`{accepted, rejected[{id, reason}], pull, cursor, hasMore, stats}`). 409 `upgrade_required`, 413 over 1 MB |
| `GET /account/delete` | static page (Hebrew RTL, with an English part) on how to delete the account; no sign-in |

Access token: HS256 JWT, claims `sub` (user id), `sid` (auth session id), `iat`, `exp` = 1 hour; the gate checks the signature, then the live session row (not revoked, not expired). Refresh token: 32 random bytes, base64url; only its SHA-256 is stored; 180 days from the last rotation; each use rotates it and moves the old hash to `prev_refresh_hash`. The client must refresh single-flight per device and store the new token before using it: a lost response or two simultaneous refreshes look like a replay and end the session.

### Sync semantics

- The user id always comes from the token. Events are stored as the validated, re-serialised object (unknown keys are dropped), `INSERT ... ON CONFLICT DO NOTHING`, so a re-push is accepted again and changes nothing (the first copy of an id wins). An id that already belongs to another account is rejected `id_conflict`.
- Per-event rejections (the rest of the batch still goes through): `invalid_event: <field>`, `created_in_future` (more than 1 day ahead), `created_too_old` (before 2025), `updated_in_future` (prefs), `bad_local_day` (a session whose `localDay` is more than 2 days from the UTC date of `createdAt`), `too_many_sessions` (40 per local day, stored plus earlier in the batch; duplicates never count), `quota_exceeded` (50,000 events or 64 MB per user), `id_conflict`.
- Pull: this user's events with `seq > cursor` in seq order, at most 500 events and about 2 MB per page, never including the ids pushed in the same request; `cursor` is the last returned seq (the input cursor when nothing is returned). Consequence: a device gets its own pushed events back once on its next sync; the merge is a set union by id, so this is harmless.
- Account prefs are not stored a second time: a device merges the pulled `prefs` events with core's `mergePrefs` (last writer wins per field). The `account_prefs` table is unused for now.
- `user_stats` is updated only when a push inserted something (or `clientStats` changed): `total_xp` is incremented in SQL by the XP of the newly inserted sessions; streak, `last_active_day` and `week_xp` are recomputed from the log (the newest 400 active days). `weekStart` is the Sunday of the week of `last_active_day` (Israeli weeks), so a reader that sees a `weekStart` older than the current Sunday shows the week as 0, and `streak_current` is the run that ends on `last_active_day` (show 0 when that is before yesterday). `clientStats` (learned items, strengthened this week, current step) are stored as given and are display-only. Baseline events are stored and synced but do not feed the server stats yet.

### Limits and abuse

- Rate limit: 10 requests/minute per IP on `/auth/google`, 30 on `/auth/refresh`, 60 per signed-in user on everything else. It is an in-memory sliding window **per isolate**, so best effort only (several isolates multiply it, a recycled isolate forgets it); it blunts a noisy client, it is not a security boundary.
- Bodies: 16 KB on auth and profile routes, 1 MB on sync (the header and the stream are both checked).
- Nothing from a token, an email, a name or a request body is logged or put in an error message.

### D1 cost (rows read / written, index entries included; measured with the local emulator)

| Request | Read | Written | D1 calls |
|---|---|---|---|
| any authenticated request (the gate) | 1 | 0 | 1 |
| sync with nothing to send, cursor current | ~5 | 0 | 2 |
| sync pulling n events | ~5 + 2n | 0 | 2 |
| sync pushing 1 session, 60 active days of history | ~140 (about 2 per active day) | 6 (event 5, stats 1) | 6 |
| sync pushing k sessions | as above | 5k + 1 | 6 |
| sign-in (new / existing user) | 2 / 8 | 10 / 6 | 2 |
| refresh | ~4 | 3 | 2 |

So the free tier's 100,000 rows written per day is about 16,000 finished sessions, and the plan's "10 rows written per user per day" is closer to 30 (5 sessions x 6).

## Local development

```bash
pnpm install
pnpm --filter @app/api dev                  # wrangler dev on http://localhost:8787
pnpm --filter @app/api db:migrate:local     # create the local D1 tables (needed for routes that use the DB)
curl localhost:8787/v1/health
```

Local secrets go in `backend/api/.dev.vars` (git-ignored), for example `JWT_SECRET=` followed by at least 32 random characters (the Worker answers 503 `auth_not_configured` with a shorter secret). Sign-in also needs `GOOGLE_CLIENT_IDS` (set it in `.dev.vars` too to try it locally).

## Tests and typecheck

```bash
pnpm --filter @app/api test         # vitest inside workerd (Miniflare), local D1, no network
pnpm --filter @app/api typecheck
```

The tests read `wrangler.jsonc` and apply `migrations/` to a local D1 in `test/setup.ts`; the static assets come from `dist-public`, assembled in fixture mode by the `test` script (see "Static assets"). The pool bundles an older workerd than `wrangler deploy`, so `vitest.config.ts` pins an older `compatibilityDate` for tests only.

## Static assets: the web app and content packs

The Worker's `assets.directory` is `./dist-public`, a **build artefact** (git-ignored) that `scripts/assemble-public.mjs` assembles from three places:

| In `dist-public/` | Comes from | How it is built |
|---|---|---|
| `/` (`index.html`, `learn.html`, `/_expo/static/*`, `/assets/*`, `manifest.webmanifest`, `icons/*`) | `apps/mobile/dist-web/` | `EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web` |
| `/content/manifest.json`, `/content/units/uNN.<hash>.json`, `/content/audio/uNN.<hash>.bin`, `/content/lexicon.<hash>.json` | `generated/packs/` | `pnpm build-content` |
| `_headers` | generated by the script | (cache rules, below) |

If `dist-web/` is missing the script warns and serves `public-placeholder/index.html` instead; if `generated/packs/manifest.json` is missing it stops and tells you to run `pnpm build-content`. The script also refuses to publish a pack file that has no content hash in its name, because those are served as immutable.

```bash
pnpm build-content
EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web
pnpm --filter @app/api assemble       # -> backend/api/dist-public
pnpm --filter @app/api dev            # runs assemble first, then wrangler dev on http://localhost:8787
```

`dev` and `deploy` run `assemble` first, so after `export:web` or `build-content` just restart them. `test` runs `assemble --fixture` (the placeholder page plus a tiny set of fixture packs in `scripts/fixtures/packs`, nothing from the build), so the tests do not depend on what was built before and need no Expo export. Run tests with `pnpm test`, not bare `vitest`, so the assets dir exists.

What is served where (`wrangler.jsonc` keeps `not_found_handling: "single-page-application"` and `run_worker_first: ["/v1/*", "/i/*", "/account/*"]`):

- `/v1/*` (and later `/i/*`, `/account/*`): the Worker code, never an asset and never the SPA fallback.
- `/content/*`: packs, exact files only. A missing pack is the SPA fallback page, so clients must check the status and the hash, not just "got a response".
- Everything else: a file from the web export, and for any other path (a deep link such as `/lesson/u01.l1`) the web app's `index.html`, which routes on the client. The exported route files all have the same bytes (the app renders on the client).

Cache rules (`_headers`; the rules do not overlap, because values of one header from several matching rules are joined):

| URL | `Cache-Control` |
|---|---|
| `/content/units/*`, `/content/audio/*`, `/content/lexicon.*` (hashed names) | `public, max-age=31536000, immutable` |
| `/_expo/static/*`, `/assets/*` (Metro hashes every file name) | `public, max-age=31536000, immutable` |
| `/content/manifest.json` | `public, max-age=300` |
| `/`, `/index.html` and every exported page (`/learn`, `/learn.html`, ...) | `no-cache` |
| anything else (`manifest.webmanifest`, `icons/*`, `favicon.ico`, SPA fallback) | the asset layer's default, `public, max-age=0, must-revalidate` |

`/assets/__node_modules/@expo-google-fonts/...` is requested with a literal `@`, which the asset layer answers with a 307 to the `%40` form (then 200, immutable). It costs one extra round trip per font on a cold cache and is harmless.

### The web app on iPhone

The web app is served from the Worker's own URL (`https://arabic-api.<account>.workers.dev/`, or a custom domain later), one origin with the API, so there is no CORS. On an iPhone, open that URL in Safari, tap Share, then **Add to Home Screen**: it installs as a standalone, full-screen app named "ערבית מדוברת". What makes that work lives in `apps/mobile`: `src/app/+html.tsx` (the root HTML of the export: `lang="he" dir="rtl"`, `viewport-fit=cover`, the `apple-mobile-web-app-*` meta tags, the touch icon and manifest links), `public/manifest.webmanifest` and `public/icons/` (Expo copies `public/` to the export root). The web app needs the network on first load; a service worker for full offline use is a later work package (W-03).

## One-time setup (Ben)

1. Create a free Cloudflare account and log in: `pnpm --filter @app/api exec wrangler login`.
2. Create the database: `pnpm --filter @app/api exec wrangler d1 create arabic`. Paste the printed `database_id` into `wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
3. Set the signing secret (never put it in the repo): `pnpm --filter @app/api exec wrangler secret put JWT_SECRET` and paste a long random value of at least 32 characters (for example the output of `openssl rand -base64 48`). Rotating it invalidates every access token at once; clients simply refresh and carry on (sessions and refresh tokens are not affected).
4. In `wrangler.jsonc` set `vars.GOOGLE_CLIENT_IDS` to the comma-separated Google OAuth client ids (Android, iOS, Web) and `vars.APP_ORIGIN` to the Worker's public origin. Neither is secret.
5. Deploy once by hand (below) to check it works. The first `wrangler deploy` prints the `*.workers.dev` URL.

## Deploy

```bash
pnpm build-content && EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web   # the web app and the packs
pnpm --filter @app/api db:migrate:remote    # wrangler d1 migrations apply arabic --remote
pnpm --filter @app/api deploy               # assemble, then wrangler deploy
```

To deploy from GitHub Actions on every push to `main`, add the repository secrets `CLOUDFLARE_API_TOKEN` (a token with Workers and D1 edit permission) and `CLOUDFLARE_ACCOUNT_ID`, then set the repository variable `CF_DEPLOY` to `1`. The `deploy-api` job in `.github/workflows/ci.yml` runs only after `check` passes and only when `CF_DEPLOY` is `1`. In order it installs, runs `pnpm build-content`, exports the web app (`EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web`), assembles `dist-public`, applies the D1 migrations and runs `wrangler deploy`, so every deploy ships the API, the web app and the content packs together.

Migrations are append-only: add `migrations/0002_<name>.sql`, never edit one that has been applied remotely.

## Free tier

Workers: 100,000 requests/day. D1: 100,000 rows written and 5 million rows read per day, 5 GB. Static assets: unlimited requests. Since 2026-09-01 D1 queries fail once a daily free limit is exceeded; the app is offline-first, so sync simply retries later. One finished session costs one `events` row plus one `user_stats` upsert, which D1 bills as about 6 rows written because index entries count (see the cost table above); Workers Free also allows only 10 ms of CPU per request, and validating a maximal push of 200 sessions with 30 reviews each takes about 10 ms, so a client should send at most a few dozen events per request. `/v1/health` touches no binding. See ADR 0007 section 2 for the budget and the portability rule (Hono and Drizzle run on Node, Bun and Deno; no Cloudflare-only API outside `env.ts` and `db/client.ts`).
