// The pure part of scripts/reports.mjs (the CLI that reads and handles problem reports, ADR 0011): the SQL it sends to D1
// and the Markdown it prints. No imports and no I/O, so it runs in Node and in the Worker test pool alike (test/reports.test.ts
// runs the SQL against a real D1); its types are in reportsLib.d.mts.

/** The reports `list` prints at most (newest first); more are left for the next `list` after some are handled. */
export const DEFAULT_LIMIT = 200;

/** The columns of `problem_reports` the CLI reads, in the order the SQL selects them. */
export const COLUMNS = [
  "id",
  "user_id",
  "source",
  "reason",
  "note",
  "reported_at",
  "app_version",
  "platform",
  "content_version",
  "route",
  "lesson_id",
  "exercise_id",
  "exercise_kind",
  "prompt",
  "answer",
  "verdict",
  "created_at",
  "handled_at",
];

/** A report id is made by the app: a lowercase UUIDv7 (`EventId` in packages/sync-protocol). Nothing else is ever put into SQL. */
export const REPORT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const isReportId = (value) => typeof value === "string" && REPORT_ID_PATTERN.test(value);

/** The D1 database name of wrangler.jsonc (`d1_databases[0].database_name`), read with a regex because the file is JSONC. */
export function databaseNameFrom(configText) {
  const name = /^[^/\n]*"database_name"\s*:\s*"([^"]+)"/m.exec(configText)?.[1];
  if (!name || !/^[A-Za-z0-9_-]+$/.test(name)) throw new Error("no usable database_name in wrangler.jsonc");
  return name;
}

/**
 * Whether the report has a screenshot (ADR 0011 §4a): 1 or 0, from the screenshots table's primary key (one index entry per
 * report; the image itself is not read). Selected by `list` after COLUMNS as `has_screenshot`.
 */
const HAS_SCREENSHOT =
  "EXISTS (SELECT 1 FROM problem_report_screenshots s WHERE s.user_id = problem_reports.user_id AND s.report_id = problem_reports.id) AS has_screenshot";

/** `SELECT` for `list`: the unhandled reports (all of them with `all`), newest first, at most `limit`, with `has_screenshot`. */
export function listSql({ all = false, limit = DEFAULT_LIMIT } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw new Error("limit must be an integer from 1 to 5000");
  const where = all ? "" : " WHERE handled_at IS NULL";
  return `SELECT ${COLUMNS.join(", ")}, ${HAS_SCREENSHOT} FROM problem_reports${where} ORDER BY created_at DESC LIMIT ${limit}`;
}

/** `SELECT` for `alerts`: the sign-ins our own configuration refused (migration 0012), latest first. */
export const ALERTS_SQL = "SELECT key, first_at, last_at, count FROM sign_in_alerts ORDER BY last_at DESC";

/** `DELETE` for `alerts clear`, once the configuration is fixed: a row that comes back means it is not. */
export const CLEAR_ALERTS_SQL = "DELETE FROM sign_in_alerts";

/** The `alerts` rows as Markdown, each with what to do; "none" when the table is empty. */
export function formatAlerts(rows) {
  if (rows.length === 0) return "No sign-in alerts.\n";
  const lines = ["# Sign-in alerts", "", "| Problem | First | Last | Sign-ins refused |", "|---|---|---|---|"];
  for (const r of rows) lines.push(`| ${r.key} | ${r.first_at} | ${r.last_at} | ${r.count} |`);
  lines.push(
    "",
    "auth_client_unknown: add the client id to GOOGLE_CLIENT_IDS (backend/api/wrangler.jsonc) and apps/mobile/AUTH-SETUP.md, deploy, then `reports alerts clear`.",
  );
  return `${lines.join("\n")}\n`;
}

/** A user id as stored in `users.id` (a UUID; the pattern is wider only so test ids work). Nothing else is ever put into SQL. */
export const USER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A report is named by `user_id:id`: the primary key of `problem_reports` is (user_id, id), and a report id is chosen by the
 * sender, so a bare id could name another person's report that happens to carry the same id. Returns `{ userId, id }`,
 * or null when the text is not exactly that.
 */
export function parseReportRef(value) {
  if (typeof value !== "string") return null;
  const at = value.indexOf(":");
  if (at < 0) return null;
  const userId = value.slice(0, at);
  const id = value.slice(at + 1);
  return USER_ID_PATTERN.test(userId) && isReportId(id) ? { userId, id } : null;
}

function parseRefs(refs) {
  if (!Array.isArray(refs) || refs.length === 0) throw new Error("give at least one report as user_id:id");
  if (refs.length > 100) throw new Error("at most 100 reports at a time");
  const parsed = refs.map((ref) => {
    const p = parseReportRef(ref);
    if (!p) throw new Error(`not a report (expected user_id:id): ${JSON.stringify(String(ref).slice(0, 80))}`);
    return p;
  });
  return [...new Map(parsed.map((p) => [`${p.userId}:${p.id}`, p])).values()];
}

const pairs = (refs) => parseRefs(refs).map((p) => `('${p.userId}', '${p.id}')`).join(", ");

/** `UPDATE` for `handle`: sets `handled_at` to `now` on the still unhandled reports named `user_id:id`. Every reference is checked first. */
export function handleSql(refs, now) {
  const list = pairs(refs);
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("now must be a valid Date");
  return `UPDATE problem_reports SET handled_at = '${now.toISOString()}' WHERE handled_at IS NULL AND (user_id, id) IN (VALUES ${list})`;
}

/** `SELECT` for `handle`'s check afterwards: which of these reports are handled now (wrangler's local D1 does not report `meta.changes`). */
export function handledAmongSql(refs) {
  return `SELECT user_id, id FROM problem_reports WHERE handled_at IS NOT NULL AND (user_id, id) IN (VALUES ${pairs(refs)})`;
}

/**
 * `SELECT` for `shot`: the screenshot of the report named `user_id:id`, as hex (wrangler's JSON has no way to print a BLOB),
 * with its length. No row: the report has no screenshot (or does not exist).
 */
export function screenshotSql(ref) {
  const p = parseReportRef(ref);
  if (!p) throw new Error(`not a report (expected user_id:id): ${JSON.stringify(String(ref).slice(0, 80))}`);
  return `SELECT bytes, hex(jpeg) AS hex FROM problem_report_screenshots WHERE user_id = '${p.userId}' AND report_id = '${p.id}'`;
}

/** The JPEG bytes of a `screenshotSql` row; throws unless they are whole hex of the stated length and start like a JPEG. */
export function screenshotBytes(row) {
  const hex = row?.hex;
  if (typeof hex !== "string" || hex.length % 2 !== 0 || !/^[0-9A-Fa-f]*$/.test(hex)) throw new Error("not a screenshot row");
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  if (bytes.length !== Number(row.bytes)) throw new Error("screenshot length does not match");
  if (bytes.length < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw new Error("screenshot is not a JPEG");
  return bytes;
}

/** The file name `list --shots` writes a report's screenshot to: `<user_id>_<id>.jpg` (both checked, so it is a plain name). */
export function screenshotFileName(ref) {
  const p = parseReportRef(ref);
  if (!p) throw new Error(`not a report (expected user_id:id): ${JSON.stringify(String(ref).slice(0, 80))}`);
  return `${p.userId}_${p.id}.jpg`;
}

/**
 * The rows of `wrangler d1 execute --json`: an array with one entry per statement, each `{results, success, meta}`.
 * Returns the first statement's rows and its `meta.changes`.
 */
export function parseWranglerResult(stdout) {
  let parsed;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    throw new Error("wrangler did not print JSON");
  }
  const first = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!first || first.success === false) throw new Error("wrangler reported a failed statement");
  return { rows: Array.isArray(first.results) ? first.results : [], changes: Number(first.meta?.changes ?? 0) };
}

/** One line of text: whitespace runs collapsed, backticks swapped for quotes so inline code spans stay intact. */
const line = (text) => String(text).replace(/\s+/g, " ").replace(/`/g, "'").trim();

/** Reports grouped by lesson, then by exercise (or by screen route when there is no exercise), in order of the newest report of each group. */
export function groupReports(rows) {
  const lessons = new Map();
  for (const row of rows) {
    const lessonKey = row.lesson_id ?? "";
    const lesson = lessons.get(lessonKey) ?? { lessonId: row.lesson_id ?? null, groups: new Map() };
    lessons.set(lessonKey, lesson);
    const groupKey = row.exercise_id ? `e:${row.exercise_id}` : `s:${row.route ?? ""}`;
    const group = lesson.groups.get(groupKey) ?? {
      exerciseId: row.exercise_id ?? null,
      exerciseKind: row.exercise_kind ?? null,
      route: row.exercise_id ? null : (row.route ?? null),
      reports: [],
    };
    lesson.groups.set(groupKey, group);
    group.reports.push(row);
  }
  return [...lessons.values()].map((l) => ({ lessonId: l.lessonId, groups: [...l.groups.values()] }));
}

function formatReport(r) {
  const head = [`**${line(r.reason)}**`];
  if (r.verdict) head.push(`verdict: ${line(r.verdict)}`);
  head.push(line(r.reported_at ?? r.created_at));
  head.push(`${line(r.platform)} ${line(r.app_version)}`);
  if (r.content_version) head.push(`content ${line(r.content_version)}`);
  // `user_id:id` is what `handle` takes: the id alone is not unique (the primary key is user_id + id).
  head.push(`id \`${line(r.user_id)}:${line(r.id)}\``);
  const lines = [`- ${head.join(" · ")}`];
  if (r.prompt) lines.push(`  - prompt: ${line(r.prompt)}`);
  if (r.answer) lines.push(`  - answer: ${line(r.answer)}`);
  if (r.note) lines.push(`  - note: ${line(r.note)}`);
  // A saved screenshot (`list --shots <dir>`) shows its path; otherwise how to fetch it.
  if (r.screenshot_file) lines.push(`  - screenshot: ${line(r.screenshot_file)}`);
  else if (r.has_screenshot) lines.push(`  - screenshot: yes (\`reports shot ${line(r.user_id)}:${line(r.id)}\`)`);
  if (r.handled_at) lines.push(`  - handled: ${line(r.handled_at)}`);
  return lines.join("\n");
}

/** The Markdown `list` prints: reports newest first, grouped by lesson then exercise. `all` only changes the title. */
export function formatMarkdown(rows, { all = false } = {}) {
  const title = all ? "Problem reports" : "Unhandled problem reports";
  if (rows.length === 0) return `# ${title}\n\nNone.\n`;
  const out = [`# ${title} (${rows.length})`];
  for (const lesson of groupReports(rows)) {
    out.push("", lesson.lessonId ? `## Lesson ${line(lesson.lessonId)}` : "## Not in a lesson");
    for (const g of lesson.groups) {
      if (g.exerciseId) out.push("", `### Exercise ${line(g.exerciseId)}${g.exerciseKind ? ` (${line(g.exerciseKind)})` : ""}`);
      else out.push("", `### Screen ${g.route ? line(g.route) : "(unknown)"}`);
      out.push("", ...g.reports.map(formatReport));
    }
  }
  return `${out.join("\n")}\n`;
}
