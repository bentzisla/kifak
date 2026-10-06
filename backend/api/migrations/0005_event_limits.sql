-- Free-tier abuse limits on sync (F1, F2): counters on user_stats, so the limits cost no extra row and no extra query
-- (the stats row is already read by every sync and already written by every push that stores something).
-- Hand-written to match src/db/schema.ts; keep the two in step. Additive only: ADD COLUMN rewrites no rows.
--
--   ins_day, ins_count  the UTC day of the latest push that stored events, and how many new events were stored that day
--                       (the daily budget). On any other day the count is read as 0 and starts over with the next push.
--   ins_prefs           how many of those were prefs events (their own daily cap).
--   baseline_count      baseline events stored, ever (at most 3 per user).
ALTER TABLE user_stats ADD COLUMN ins_day TEXT;
ALTER TABLE user_stats ADD COLUMN ins_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_stats ADD COLUMN ins_prefs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_stats ADD COLUMN baseline_count INTEGER NOT NULL DEFAULT 0;

-- Learners who already have baselines: count them, so "3 per user ever" holds for them too.
UPDATE user_stats
SET baseline_count = (SELECT count(*) FROM events e WHERE e.user_id = user_stats.user_id AND e.type = 'baseline')
WHERE EXISTS (SELECT 1 FROM events e WHERE e.user_id = user_stats.user_id AND e.type = 'baseline');
