-- ADR 0010: the friend day chart and nudges. Hand-written to match src/db/schema.ts; additive only.
--
--   user_stats.recent_days  JSON text, the sessions and XP per day for the (at most) 7 days that end on last_active_day,
--                           oldest first: [{"d":"2026-10-09","xp":35,"n":3},...]. Written by the same upsert as week_xp and
--                           the masks on every push that stores a session. NULL = not computed yet (the friend profile then
--                           sends no `recentDays` until that person's next push).
--   nudges                  one row per nudge sent between two people who follow each other. `sender_day` is the sender's
--                           local day (the one-per-pair-per-day and 20-a-day limits count by it); `seen_at` is set when the
--                           recipient's app has shown it. A daily sweep deletes rows older than 7 days.
ALTER TABLE user_stats ADD COLUMN recent_days TEXT;

CREATE TABLE nudges (
  id TEXT PRIMARY KEY,
  from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template TEXT NOT NULL,
  text TEXT,
  sender_day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  seen_at TEXT
);

CREATE INDEX idx_nudges_to ON nudges(to_id, seen_at, created_at);
CREATE INDEX idx_nudges_from_day ON nudges(from_id, sender_day);
