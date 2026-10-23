-- Audit B11: a Google ID token signs in once. The Worker remembers the SHA-256 (hex) of every ID token it accepted, so a
-- stolen token cannot be replayed within its hour. Hand-written to match src/db/schema.ts; additive only.
--
--   token_hash  SHA-256 of the raw token string, never the token itself (nothing in this table signs anybody in).
--   expires_at  the token's own `exp` (ISO). After it Google's signature check refuses the token anyway, so the row is dead:
--               every sign-in deletes up to 50 such rows first (src/auth/usedTokens.ts), so the table holds about an hour of
--               sign-ins and needs no cron.
CREATE TABLE used_google_tokens (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE INDEX idx_used_google_tokens_expires ON used_google_tokens(expires_at);
