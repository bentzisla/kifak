# @app/api

The backend of the app: one Cloudflare Worker (Hono router, Drizzle on D1) that serves the API under `/v1/*` and, as static assets of the same origin, the web app and content packs. Decisions are in [ADR 0007](../../docs/adr/0007-accounts-backend-sync-friends.md) and [the plan, section 3](../../docs/plans/2026-10-next-level.md).

Today it has the skeleton only: `GET /v1/health`, a JSON 404 for unknown `/v1/*`, the D1 schema (`users`, `auth_sessions`, `events`, `account_prefs`, `user_stats`) and a placeholder page at `/`. Auth, sync and friends come in later work packages. The wire format shared with the app lives in `packages/sync-protocol`.

```
src/index.ts        Hono app: request id, /v1 router, asset fallthrough, error handler
src/routes/v1.ts    everything under /v1 (mount new routers above the 404 catch-all)
src/http.ts         apiError() and the error handler (never leaks stack traces or personal data)
src/env.ts          Env: the bindings (DB, ASSETS, GOOGLE_CLIENT_IDS, APP_ORIGIN, JWT_SECRET)
src/db/schema.ts    Drizzle tables; migrations/0001_init.sql is the hand-written twin, keep them in step
src/db/client.ts    db(env): the only D1-specific file besides env.ts
public/             static assets (placeholder page; the web export replaces it)
```

## Local development

```bash
pnpm install
pnpm --filter @app/api dev                  # wrangler dev on http://localhost:8787
pnpm --filter @app/api db:migrate:local     # create the local D1 tables (needed for routes that use the DB)
curl localhost:8787/v1/health
```

Local secrets go in `backend/api/.dev.vars` (git-ignored), for example `JWT_SECRET=anything-long-and-random`.

## Tests and typecheck

```bash
pnpm --filter @app/api test         # vitest inside workerd (Miniflare), local D1, no network
pnpm --filter @app/api typecheck
```

The tests read `wrangler.jsonc` and apply `migrations/` to a local D1 in `test/setup.ts`. The pool bundles an older workerd than `wrangler deploy`, so `vitest.config.ts` pins an older `compatibilityDate` for tests only.

## One-time setup (Ben)

1. Create a free Cloudflare account and log in: `pnpm --filter @app/api exec wrangler login`.
2. Create the database: `pnpm --filter @app/api exec wrangler d1 create arabic`. Paste the printed `database_id` into `wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.
3. Set the signing secret (never put it in the repo): `pnpm --filter @app/api exec wrangler secret put JWT_SECRET` and paste a long random value (for example the output of `openssl rand -base64 48`).
4. In `wrangler.jsonc` set `vars.GOOGLE_CLIENT_IDS` to the comma-separated Google OAuth client ids (Android, iOS, Web) and `vars.APP_ORIGIN` to the Worker's public origin. Neither is secret.
5. Deploy once by hand (below) to check it works. The first `wrangler deploy` prints the `*.workers.dev` URL.

## Deploy

```bash
pnpm --filter @app/api db:migrate:remote    # wrangler d1 migrations apply arabic --remote
pnpm --filter @app/api deploy               # wrangler deploy
```

To deploy from GitHub Actions on every push to `main`, add the repository secrets `CLOUDFLARE_API_TOKEN` (a token with Workers and D1 edit permission) and `CLOUDFLARE_ACCOUNT_ID`, then set the repository variable `CF_DEPLOY` to `1`. The `deploy-api` job in `.github/workflows/ci.yml` runs only after `check` passes and only when `CF_DEPLOY` is `1`; it applies the D1 migrations and then deploys.

Migrations are append-only: add `migrations/0002_<name>.sql`, never edit one that has been applied remotely.

## Free tier

Workers: 100,000 requests/day. D1: 100,000 rows written and 5 million rows read per day, 5 GB. Static assets: unlimited requests. Since 2026-09-01 D1 queries fail once a daily free limit is exceeded; the app is offline-first, so sync simply retries later. One finished session costs one `events` row plus one `user_stats` upsert, and `/v1/health` touches no binding. See ADR 0007 section 2 for the budget and the portability rule (Hono and Drizzle run on Node, Bun and Deno; no Cloudflare-only API outside `env.ts` and `db/client.ts`).
