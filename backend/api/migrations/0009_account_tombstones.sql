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

--   deleted_devices         one row per (account, device) whose sync log the deleted account held: SHA-256 of
--                           "<user id>:<device id>" (events.device_id), and the deletion time. POST /v1/me/previous-account
--                           answers `deleted: true` to a device that still holds that store, even when its refresh token
--                           was already dead (revoked, expired, offline too long), so the next sign-in adopts the store
--                           instead of leaving it to an owner that no longer exists. Kept DELETED_DEVICE_KEEP_DAYS (365)
--                           days. The hash needs both ids, so an account id alone (which friends see) never answers it.
CREATE TABLE deleted_devices (
  pair_hash TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL
) WITHOUT ROWID;
