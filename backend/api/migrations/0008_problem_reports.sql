-- ADR 0011: problem reports. Hand-written to match src/db/schema.ts; additive only.
--
--   problem_reports  one row per report a signed-in learner sent about an exercise or a screen (POST /v1/problem-reports).
--                    `id` is made by the app, so the key is (user_id, id): a retry of the same report is stored once and one
--                    user's id can never collide with another's. `reported_at` is the device's time, `created_at` the server's
--                    (the per-day limit and the sweep count by it). `handled_at` is set by backend/api/scripts/reports.mjs.
--                    Deleted with the account. The daily sweep deletes rows handled more than 180 days ago or created more
--                    than 365 days ago.
CREATE TABLE problem_reports (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  source TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  reported_at TEXT NOT NULL,
  app_version TEXT NOT NULL,
  platform TEXT NOT NULL,
  content_version TEXT,
  route TEXT,
  lesson_id TEXT,
  exercise_id TEXT,
  exercise_kind TEXT,
  prompt TEXT,
  answer TEXT,
  verdict TEXT,
  created_at TEXT NOT NULL,
  handled_at TEXT,
  PRIMARY KEY (user_id, id)
);

-- "Unhandled, newest first": handled_at IS NULL is one range of this index, in created_at order.
CREATE INDEX idx_problem_reports_handled ON problem_reports(handled_at, created_at);
-- The per-user count of the last 24 hours.
CREATE INDEX idx_problem_reports_user_day ON problem_reports(user_id, created_at);
