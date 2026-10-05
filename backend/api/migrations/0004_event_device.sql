-- Which device pushed an event (the sync request's deviceId, at most 64 characters), so a pull can leave a device's own
-- events out instead of echoing every earlier batch back to it. Hand-written to match src/db/schema.ts; additive only.
--
-- Nullable on purpose: rows stored before this migration keep NULL and are always pulled (the device that wrote them is
-- not known). No index: the pull is still the range scan of idx_events_user_seq (user_id = ? AND seq > ?) in seq order,
-- and device_id is a residual filter on that same scan (test/migrations.test.ts asserts the plan). ADD COLUMN rewrites
-- no rows and adds no index entry, so writing an event still costs the same rows.
ALTER TABLE events ADD COLUMN device_id TEXT;
