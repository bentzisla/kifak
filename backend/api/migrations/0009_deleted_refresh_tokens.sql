-- Account deletion seen from another device. Hand-written to match src/db/schema.ts; additive only.
--
--   deleted_refresh_tokens  the SHA-256 hashes (as in auth_sessions.refresh_hash) of the refresh tokens that were still
--                           usable when their account was deleted (DELETE /v1/me), current and previous, with the time the
--                           token would have expired. POST /v1/auth/refresh answers 401 `account_deleted` to such a token,
--                           so a second device learns that the account is gone instead of "sign in again" (which would make
--                           a new account and leave that device's progress in a store whose owner no longer exists).
--                           No user id, no email, no time of deletion: a hash and an expiry only. The daily sweep deletes a
--                           row once its token would have expired anyway; at most two rows per session, 20 sessions a user.
CREATE TABLE deleted_refresh_tokens (
  refresh_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
) WITHOUT ROWID;
