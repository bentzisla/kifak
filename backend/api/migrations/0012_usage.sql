-- ADR 0029 §2-§3: the anonymous usage batches of the app. Hand-written to match src/db/schema.ts; additive only.
-- None of these tables has a user_id or any link to an account: `analytics_id` is 32 random hex characters made on the
-- device (it changes when the learner resets progress or turns the switch off and on), and no IP or time of day is kept.
--
--   usage_days           one row per (analytics_id, local day), written once by POST /v1/usage (a second batch for the
--                        same day is ignored). `lessons` and `kinds` are the day's JSON arrays as the strict wire schema
--                        validated them (UsageLesson[], UsageKindStat[]): ids of the course, kind names and numbers only.
--                        `received_on` is the server's UTC date, not a timestamp. Deleted 180 days after `day` by the
--                        daily sweep, which first folds the row into the two tables below.
--   usage_lesson_months  what stays beyond 180 days, per calendar month and lesson, with no analytics id: plays, how many
--                        were played to the end, and the active seconds of the timed ones among those.
--   usage_months         the same per month for the day totals: days with activity, lessons done, reviews, days the goal was met.
CREATE TABLE usage_days (
  analytics_id TEXT NOT NULL,
  day TEXT NOT NULL,
  received_on TEXT NOT NULL,
  app_version TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  content_schema_version INTEGER NOT NULL,
  lessons_done INTEGER NOT NULL,
  reviews INTEGER NOT NULL,
  goal_met INTEGER NOT NULL CHECK (goal_met IN (0, 1)),
  lessons TEXT NOT NULL,
  kinds TEXT NOT NULL,
  PRIMARY KEY (analytics_id, day)
);

CREATE INDEX idx_usage_days_day ON usage_days(day);

CREATE TABLE usage_lesson_months (
  month TEXT NOT NULL,
  lesson_id TEXT NOT NULL,
  plays INTEGER NOT NULL,
  completions INTEGER NOT NULL,
  timed_completions INTEGER NOT NULL,
  active_seconds INTEGER NOT NULL,
  PRIMARY KEY (month, lesson_id)
);

CREATE TABLE usage_months (
  month TEXT PRIMARY KEY,
  active_days INTEGER NOT NULL,
  lessons_done INTEGER NOT NULL,
  reviews INTEGER NOT NULL,
  goal_days INTEGER NOT NULL
);
