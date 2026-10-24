-- ADR 0011 §4a: the screenshot a learner may attach to a problem report. Hand-written to match src/db/schema.ts; additive only.
--
--   problem_report_screenshots  at most one per report, in a table of its own so that problem_reports stays light (the
--                               triage script lists hundreds of reports without reading an image). `jpeg` is the image as
--                               sent (a JPEG of at most 400 KB; the Worker checked its magic bytes), `bytes` its length.
--                               The key is the report's own (user_id, report_id) with ON DELETE CASCADE, so a screenshot is
--                               deleted with its report: by the daily sweep of old reports, and with the account (users ->
--                               problem_reports -> here). `created_at` is the server's time; the per-user limits (10 per
--                               rolling 24 hours, 100 stored) count index entries of idx_problem_report_screenshots_user_day.
--                               `jpeg` is the last column, so reading the others never touches the image's overflow pages.
CREATE TABLE problem_report_screenshots (
  user_id TEXT NOT NULL,
  report_id TEXT NOT NULL,
  bytes INTEGER NOT NULL CHECK (bytes > 0 AND bytes <= 409600),
  created_at TEXT NOT NULL,
  jpeg BLOB NOT NULL,
  PRIMARY KEY (user_id, report_id),
  FOREIGN KEY (user_id, report_id) REFERENCES problem_reports(user_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_problem_report_screenshots_user_day ON problem_report_screenshots(user_id, created_at);
