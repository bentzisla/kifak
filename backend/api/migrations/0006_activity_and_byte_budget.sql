-- Two more counters on user_stats, again so they cost no extra row and no extra query (the row is already read by every
-- sync and written by every push that stores something). Hand-written to match src/db/schema.ts; additive only: ADD COLUMN
-- rewrites no rows.
--
--   ins_bytes      payload bytes of the new events stored on `ins_day` (the daily byte budget, 1 MB; read as 0 on any other
--                  day, like ins_count). No backfill: at worst the day of the deploy has one more budget.
--   activity_mask  bit i (0 = last_active_day) set = a session on the day i days before last_active_day, i below 30. The
--                  friend profile's 7- and 30-day charts are drawn from it. Recomputed from the event log on every push
--                  that stores a session (like week_days_mask), so the order sessions arrive in does not matter.
ALTER TABLE user_stats ADD COLUMN ins_bytes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_stats ADD COLUMN activity_mask INTEGER NOT NULL DEFAULT 0;

-- Learners who already have sessions: fill the mask once from their log, so their friends' charts are right before the
-- next push. Each distinct local day at most 29 days before last_active_day is one bit; SUM(DISTINCT ...) of those
-- single-bit values is their bitwise OR.
UPDATE user_stats
SET activity_mask = COALESCE(
  (
    SELECT SUM(DISTINCT 1 << CAST(julianday(user_stats.last_active_day) - julianday(e.local_day) AS INTEGER))
    FROM events e
    WHERE e.user_id = user_stats.user_id
      AND e.local_day IS NOT NULL
      AND e.local_day <= user_stats.last_active_day
      AND e.local_day >= date(user_stats.last_active_day, '-29 days')
  ),
  0
)
WHERE last_active_day IS NOT NULL;
