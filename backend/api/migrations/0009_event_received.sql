-- Audit B7 / decision D6: a back-dated session must not fake the streak and XP that friends see. Hand-written to match
-- src/db/schema.ts. The two ADD COLUMNs rewrite no rows; the index swap rebuilds one index (a scan of the events table, once).
--
--   received_at  when the Worker stored the event (ISO, the server clock). NULL for rows stored before this migration:
--                when they arrived is not known.
--   counted      1 = the event counts for what friends see (streak, XP, week, activity charts), 0 = it does not. A session
--                counts when it was received at most FRIEND_COUNT_GRACE_DAYS (src/sync/limits.ts) after its local_day; one
--                synced later is still stored and still comes back to the learner's own devices on a pull, it is only left
--                out of the friend numbers. Decided once, when the event is first received. Every row stored before this
--                migration is 1: the Worker only accepts a local_day within 2 days of created_at, so those could not be
--                back-dated by more than that (and the old fakes stay, nothing here can tell them apart).
ALTER TABLE events ADD COLUMN received_at TEXT;
ALTER TABLE events ADD COLUMN counted INTEGER NOT NULL DEFAULT 1 CHECK (counted IN (0, 1));

-- The covering index of the streak, week and chart queries gets `counted` right after user_id, so they seek straight to
-- the counted sessions (`user_id = ? AND counted = 1 AND local_day < ?`) and never scan the uncounted ones: an account that
-- stores thousands of back-dated sessions does not make every later push dearer. The per-day session cap still counts
-- every session (`counted IN (0, 1)`, same index). It REPLACES idx_events_user_day_xp, so a write costs the same rows.
DROP INDEX idx_events_user_day_xp;
CREATE INDEX idx_events_user_counted_day_xp ON events(user_id, counted, local_day, xp);
