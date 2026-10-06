-- Hand-written to match src/db/schema.ts; keep the two in step. Friends tables come in a later migration.
-- Timestamps are ISO-8601 UTC text, local days are YYYY-MM-DD text, booleans are 0/1.

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  google_sub TEXT UNIQUE,
  apple_sub TEXT UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  handle TEXT UNIQUE,
  avatar_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'followers',
  searchable INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- Only the SHA-256 of a refresh token is stored; rotated_at marks a used token so a replay revokes the session.
CREATE TABLE auth_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash TEXT NOT NULL UNIQUE,
  device_label TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  rotated_at TEXT
);
CREATE INDEX idx_auth_sessions_user_id ON auth_sessions (user_id);

-- Immutable sync events; seq is the pull cursor. One finished session = one row.
CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  created_at TEXT NOT NULL,
  local_day TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX idx_events_user_seq ON events (user_id, seq);
CREATE INDEX idx_events_user_local_day ON events (user_id, local_day);

CREATE TABLE account_prefs (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE user_stats (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  total_xp INTEGER NOT NULL DEFAULT 0,
  week_xp INTEGER NOT NULL DEFAULT 0,
  week_start TEXT,
  streak_current INTEGER NOT NULL DEFAULT 0,
  streak_longest INTEGER NOT NULL DEFAULT 0,
  last_active_day TEXT,
  current_step_id TEXT,
  learned_items INTEGER NOT NULL DEFAULT 0,
  strengthened_week INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
