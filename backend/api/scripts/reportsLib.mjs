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

/** `SELECT` for `list`: the unhandled reports (all of them with `all`), newest first, at most `limit`. */
export function listSql({ all = false, limit = DEFAULT_LIMIT } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 5000) throw new Error("limit must be an integer from 1 to 5000");
  const where = all ? "" : " WHERE handled_at IS NULL";
  return `SELECT ${COLUMNS.join(", ")} FROM problem_reports${where} ORDER BY created_at DESC LIMIT ${limit}`;
}

/** `UPDATE` for `handle`: sets `handled_at` to `now` on the still unhandled reports with these ids. Every id is checked first. */
export function handleSql(ids, now) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error("give at least one report id");
  if (ids.length > 100) throw new Error("at most 100 ids at a time");
  for (const id of ids) {
    if (!isReportId(id)) throw new Error(`not a report id: ${JSON.stringify(String(id).slice(0, 60))}`);
  }
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("now must be a valid Date");
  const list = [...new Set(ids)].map((id) => `'${id}'`).join(", ");
  return `UPDATE problem_reports SET handled_at = '${now.toISOString()}' WHERE handled_at IS NULL AND id IN (${list})`;
}

/** `SELECT` for `handle`'s check afterwards: which of these ids are handled now (wrangler's local D1 does not report `meta.changes`). */
export function handledAmongSql(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error("give at least one report id");
  if (ids.length > 100) throw new Error("at most 100 ids at a time");
  for (const id of ids) {
    if (!isReportId(id)) throw new Error(`not a report id: ${JSON.stringify(String(id).slice(0, 60))}`);
  }
  return `SELECT id FROM problem_reports WHERE handled_at IS NOT NULL AND id IN (${[...new Set(ids)].map((id) => `'${id}'`).join(", ")})`;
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
  head.push(`id \`${line(r.id)}\``);
  const lines = [`- ${head.join(" · ")}`];
  if (r.prompt) lines.push(`  - prompt: ${line(r.prompt)}`);
  if (r.answer) lines.push(`  - answer: ${line(r.answer)}`);
  if (r.note) lines.push(`  - note: ${line(r.note)}`);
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
