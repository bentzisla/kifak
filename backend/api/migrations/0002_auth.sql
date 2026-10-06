-- Auth, sync and stats columns on top of 0001 (A-06, A-07). Hand-written to match src/db/schema.ts.
-- Additive only, except that the local_day index is swapped for a covering one (see below); 0001 stays untouched.

-- A display name the user edited is kept when a later Google sign-in refreshes the profile.
ALTER TABLE users ADD COLUMN display_name_custom INTEGER NOT NULL DEFAULT 0;

-- The refresh token a session used before its latest rotation (stored as a SHA-256 hash like refresh_hash).
-- Presenting it again is token reuse: the session is revoked. Indexed because the refresh lookup is "hash = ? OR prev = ?".
ALTER TABLE auth_sessions ADD COLUMN prev_refresh_hash TEXT;
CREATE INDEX idx_auth_sessions_prev_refresh ON auth_sessions (prev_refresh_hash);

-- Session XP as a column so the stats queries can run index-only (no payload reads).
-- idx_events_user_local_day is replaced by a covering (user_id, local_day, xp) index: same number of index rows
-- per insert (so the same D1 write cost), but per-day counts, XP sums and the streak days never touch the table.
-- local_day and xp stay NULL for events that are not sessions.
ALTER TABLE events ADD COLUMN xp INTEGER;
UPDATE events SET xp = json_extract(payload, '$.xp') WHERE type = 'session';
DROP INDEX idx_events_user_local_day;
CREATE INDEX idx_events_user_day_xp ON events (user_id, local_day, xp);

-- Per-user storage quota counters (events are the only unbounded table). Maintained on insert, never recomputed.
ALTER TABLE user_stats ADD COLUMN event_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_stats ADD COLUMN event_bytes INTEGER NOT NULL DEFAULT 0;
