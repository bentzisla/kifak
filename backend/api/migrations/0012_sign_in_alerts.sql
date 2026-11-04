-- Sign-in failures that are our configuration's fault, not the learner's (2026-11-03: the phone's Google tokens named an
-- Android client missing from GOOGLE_CLIENT_IDS for ten days, unseen because sessions kept refreshing). One row per problem,
-- read by `pnpm --filter @app/api reports alerts` (and the triage-reports skill). Hand-written to match src/db/schema.ts;
-- additive only.
--
--   key        what to fix, e.g. "auth_client_unknown azp 787077342280-….apps.googleusercontent.com". Only public values
--              (an OAuth client id of our own project); never a token, a claim of the account or a user id.
--   first_at   the first refused sign-in (ISO).
--   last_at    the latest one (ISO).
--   count      how many sign-ins it refused.
CREATE TABLE sign_in_alerts (
  key TEXT PRIMARY KEY,
  first_at TEXT NOT NULL,
  last_at TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1
) WITHOUT ROWID;
