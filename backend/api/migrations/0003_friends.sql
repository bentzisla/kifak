-- Friends (S-01, S-02): one-way follows, blocks, invite codes, reports, and the stats columns the friends view reads.
-- Hand-written to match src/db/schema.ts; keep the two in step. Additive: 0001 and 0002 stay untouched.
--
-- Every foreign key is ON DELETE CASCADE, so deleting an account (DELETE FROM users) also removes the follows it is on
-- either side of, the blocks it made or received, its invite code and the reports it made or that name it.
-- The small link tables are WITHOUT ROWID: the primary key IS the table, so a lookup by it reads one row and an insert
-- writes two (row + the one secondary index), which is what D1 bills.

-- follower_id follows followee_id. 'pending' = a request to a private account, waiting for the followee's approval.
CREATE TABLE follows (
  follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('active', 'pending')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
) WITHOUT ROWID;
-- "Who follows / has asked to follow me", newest first, and the follower count: all served from this index alone.
CREATE INDEX idx_follows_followee ON follows (followee_id, status, created_at);

-- blocker_id blocked this person. A block removes follows both ways and no follow can be created while one exists.
CREATE TABLE blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
) WITHOUT ROWID;
-- "Did they block me": the (blocker, blocked) lookups use the primary key; this index serves the cascade and the reverse side.
CREATE INDEX idx_blocks_blocked ON blocks (blocked_id);

-- One permanent invite code per user (10 characters, see sync-protocol INVITE_CODE_ALPHABET).
CREATE TABLE invite_codes (
  code TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
) WITHOUT ROWID;

-- Abuse reports (handled by hand by the owner). reason: 'handle' | 'name' | 'other'.
CREATE TABLE reports (
  id INTEGER PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('handle', 'name', 'other')),
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_reports_reporter ON reports (reporter_id, created_at);
CREATE INDEX idx_reports_target ON reports (target_id);

-- Handles are unique case-insensitively. They are stored lower-case already (the Worker normalises them), so this is the
-- database's own guarantee on top of users.handle UNIQUE: two handles that differ only in case can never both exist.
CREATE UNIQUE INDEX idx_users_handle_lower ON users (lower(handle));

-- What the friends view reads from user_stats.
-- week_days_mask: bit i (0 = Sunday) is set when the learner had a session on day i of the week that starts on week_start.
ALTER TABLE user_stats ADD COLUMN week_days_mask INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_stats ADD COLUMN completed_lessons INTEGER NOT NULL DEFAULT 0;

-- Fill the mask for learners who already have stats: one bit per distinct session day of their stored week.
UPDATE user_stats SET week_days_mask = COALESCE((
  SELECT SUM(DISTINCT (1 << CAST(julianday(local_day) - julianday(user_stats.week_start) AS INTEGER)))
  FROM events
  WHERE events.user_id = user_stats.user_id
    AND events.local_day >= user_stats.week_start
    AND events.local_day <= date(user_stats.week_start, '+6 days')
), 0)
WHERE week_start IS NOT NULL;
