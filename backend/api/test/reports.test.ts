import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  COLUMNS,
  databaseNameFrom,
  DEFAULT_LIMIT,
  formatMarkdown,
  groupReports,
  handledAmongSql,
  handleSql,
  isReportId,
  listSql,
  parseReportRef,
  parseWranglerResult,
  type ReportRow,
} from "../scripts/reportsLib.mjs";
import { unique, uuidv7 } from "./helpers";

// scripts/reports.mjs is the CLI (it spawns wrangler); everything it decides is in scripts/reportsLib.mjs and is tested here,
// the SQL against a real D1.

const ID_1 = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";
const ID_2 = "0199a1b2-c3d5-7000-9000-000000000001";

const row = (over: Partial<ReportRow> = {}): ReportRow => ({
  id: ID_1,
  user_id: "u1",
  source: "exercise",
  reason: "marked_wrong",
  note: null,
  reported_at: "2026-10-14T08:59:00.000Z",
  app_version: "1.6.0",
  platform: "android",
  content_version: null,
  route: null,
  lesson_id: "u01.l1",
  exercise_id: "u01.l1.e03",
  exercise_kind: "typeAnswer",
  prompt: null,
  answer: null,
  verdict: "wrong",
  created_at: "2026-10-14T09:00:00.000Z",
  handled_at: null,
  ...over,
});

describe("report ids", () => {
  it("accept only a lowercase UUIDv7 and nothing that could be SQL", () => {
    expect(isReportId(ID_1)).toBe(true);
    expect(isReportId(ID_2)).toBe(true);
    for (const bad of ["", "abc", ID_1.toUpperCase(), `${ID_1}'`, `${ID_1}' OR '1'='1`, `' OR 1=1 --`, `${ID_1};DROP TABLE users`, "0199a1b2-c3d4-4e5f-8a6b-1c2d3e4f5a6b", ` ${ID_1}`, 42, null, undefined]) {
      expect(isReportId(bad), String(bad)).toBe(false);
    }
  });
});

describe("databaseNameFrom", () => {
  it("reads the name from the JSONC config, comments and all", () => {
    expect(databaseNameFrom('{\n // "database_name": "wrong",\n "d1_databases": [{ "binding": "DB", "database_name": "arabic", "database_id": "x" }]\n}')).toBe("arabic");
  });

  it("refuses a missing or odd name", () => {
    expect(() => databaseNameFrom("{}")).toThrow();
    expect(() => databaseNameFrom('{ "database_name": "a b; rm" }')).toThrow();
  });
});

describe("listSql", () => {
  it("selects the unhandled reports newest first, or all of them", () => {
    expect(listSql()).toBe(`SELECT ${COLUMNS.join(", ")} FROM problem_reports WHERE handled_at IS NULL ORDER BY created_at DESC LIMIT ${DEFAULT_LIMIT}`);
    expect(listSql({ all: true, limit: 5 })).toBe(`SELECT ${COLUMNS.join(", ")} FROM problem_reports ORDER BY created_at DESC LIMIT 5`);
  });

  it("refuses a limit that is not a plain integer, so nothing but a number reaches the SQL", () => {
    for (const limit of [0, -1, 1.5, 5001, Number.NaN, "5; DROP TABLE users" as unknown as number]) expect(() => listSql({ limit }), String(limit)).toThrow();
  });

  it("runs on D1, returns what formatMarkdown reads and leaves handled reports out", async () => {
    const user = unique("list-user");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(user).run();
    const open = [uuidv7(Date.parse("2026-10-14T09:00:00Z")), uuidv7(Date.parse("2026-10-14T10:00:00Z"))];
    const done = uuidv7(Date.parse("2026-10-14T11:00:00Z"));
    const insert = (id: string, createdAt: string, handledAt: string | null) =>
      env.DB.prepare(
        "INSERT INTO problem_reports (user_id, id, source, reason, note, reported_at, app_version, platform, lesson_id, exercise_id, exercise_kind, prompt, answer, verdict, created_at, handled_at) VALUES (?, ?, 'exercise', 'marked_wrong', 'n', ?, '1.6.0', 'web', 'u01.l1', 'u01.l1.e03', 'typeAnswer', 'p', 'a', 'wrong', ?, ?)",
      ).bind(user, id, createdAt, createdAt, handledAt);
    await env.DB.batch([insert(open[0]!, "2026-10-14T09:00:00.000Z", null), insert(open[1]!, "2026-10-14T10:00:00.000Z", null), insert(done, "2026-10-14T11:00:00.000Z", "2026-10-15T00:00:00.000Z")]);

    const unhandled = (await env.DB.prepare(listSql()).all<ReportRow>()).results.filter((r) => r.user_id === user);
    expect(unhandled.map((r) => r.id)).toEqual([open[1], open[0]]); // newest first
    expect(Object.keys(unhandled[0]!)).toEqual([...COLUMNS]);
    const everything = (await env.DB.prepare(listSql({ all: true })).all<ReportRow>()).results.filter((r) => r.user_id === user);
    expect(everything.map((r) => r.id)).toEqual([done, open[1], open[0]]);
    expect(formatMarkdown(unhandled)).toContain(`id \`${user}:${open[1]}\``);
  });
});

describe("handleSql", () => {
  const NOW = new Date("2026-10-20T07:00:00.000Z");

  it("updates the unhandled reports named user_id:id, once each", () => {
    expect(handleSql([`u1:${ID_1}`, `u2:${ID_2}`, `u1:${ID_1}`], NOW)).toBe(
      `UPDATE problem_reports SET handled_at = '2026-10-20T07:00:00.000Z' WHERE handled_at IS NULL AND (user_id, id) IN (VALUES ('u1', '${ID_1}'), ('u2', '${ID_2}'))`,
    );
  });

  it("checks every reference before building anything, and refuses none, too many, a bare id or a bad time", () => {
    expect(() => handleSql([`u1:${ID_1}`, `u1:${ID_1}' OR '1'='1`], NOW)).toThrow(/not a report/);
    expect(() => handleSql([`u1' OR '1'='1:${ID_1}`], NOW)).toThrow(/not a report/);
    expect(() => handleSql([ID_1], NOW)).toThrow(/user_id:id/); // a bare id could name somebody else's report
    expect(() => handleSql([], NOW)).toThrow();
    expect(() => handleSql(Array.from({ length: 101 }, () => `u1:${ID_1}`), NOW)).toThrow();
    expect(() => handleSql([`u1:${ID_1}`], new Date("nope"))).toThrow();
    expect(() => handleSql([`u1:${ID_1}`], "2026-10-20" as unknown as Date)).toThrow();
  });

  it("parses user_id:id", () => {
    expect(parseReportRef(`u1:${ID_1}`)).toEqual({ userId: "u1", id: ID_1 });
    for (const bad of [ID_1, `:${ID_1}`, "u1:", `u1:abc`, `a:b:${ID_1}`, 5, null]) expect(parseReportRef(bad), String(bad)).toBeNull();
  });

  it("runs on D1 and sets handled_at only on the named, unhandled rows", async () => {
    const user = unique("handle-user");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(user).run();
    const [a, b, already] = [uuidv7(1), uuidv7(2), uuidv7(3)];
    for (const [id, handled] of [[a, null], [b, null], [already, "2026-10-01T00:00:00.000Z"]] as const) {
      await env.DB.prepare(
        "INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at, handled_at) VALUES (?, ?, 'screen', 'display', 'x', '1', 'web', 'x', ?)",
      ).bind(user, id, handled).run();
    }
    // Somebody else's report that carries the same id as `b` (the id is chosen by the sender): `handle user:b` must not touch it.
    const other = unique("handle-other");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'y@example.com', 'Y', 'x')").bind(other).run();
    await env.DB.prepare(
      "INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at) VALUES (?, ?, 'screen', 'display', 'x', '1', 'web', 'x')",
    ).bind(other, a).run();
    const res = await env.DB.prepare(handleSql([`${user}:${a}`, `${user}:${already}`], NOW)).run();
    expect(res.meta.changes).toBe(1);
    expect((await env.DB.prepare("SELECT handled_at FROM problem_reports WHERE user_id = ? AND id = ?").bind(other, a).first<{ handled_at: string | null }>())?.handled_at).toBeNull();
    const handled = async (id: string) => (await env.DB.prepare("SELECT handled_at FROM problem_reports WHERE user_id = ? AND id = ?").bind(user, id).first<{ handled_at: string | null }>())?.handled_at;
    expect(await handled(a)).toBe(NOW.toISOString());
    expect(await handled(b)).toBeNull();
    expect(await handled(already)).toBe("2026-10-01T00:00:00.000Z"); // not overwritten
  });
});

describe("handledAmongSql", () => {
  it("lists which of the ids are handled, with the same id check", async () => {
    expect(handledAmongSql([`u1:${ID_1}`, `u1:${ID_2}`, `u1:${ID_1}`])).toBe(
      `SELECT user_id, id FROM problem_reports WHERE handled_at IS NOT NULL AND (user_id, id) IN (VALUES ('u1', '${ID_1}'), ('u1', '${ID_2}'))`,
    );
    expect(() => handledAmongSql([`u1:${ID_1}' OR '1'='1`])).toThrow(/not a report/);
    expect(() => handledAmongSql([])).toThrow();
    const rows = (await env.DB.prepare(handledAmongSql([`u1:${ID_1}`])).all()).results;
    expect(Array.isArray(rows)).toBe(true);
  });
});

describe("parseWranglerResult", () => {
  it("takes the rows and the change count of the first statement", () => {
    expect(parseWranglerResult(JSON.stringify([{ results: [{ id: ID_1 }], success: true, meta: { changes: 0 } }]))).toEqual({ rows: [{ id: ID_1 }], changes: 0 });
    expect(parseWranglerResult(JSON.stringify([{ results: [], success: true, meta: { changes: 3 } }]))).toEqual({ rows: [], changes: 3 });
  });

  it("throws on output that is not wrangler's JSON or a failed statement", () => {
    expect(() => parseWranglerResult("Resource location: remote")).toThrow(/JSON/);
    expect(() => parseWranglerResult(JSON.stringify([{ results: [], success: false }]))).toThrow(/failed/);
    expect(() => parseWranglerResult("[]")).toThrow();
  });
});

describe("groupReports and formatMarkdown", () => {
  const rows = [
    row({ id: "r1", created_at: "2026-10-14T12:00:00.000Z", lesson_id: "u02.l1", exercise_id: "u02.l1.e01", exercise_kind: "tapPairs", reason: "unclear", verdict: "correct" }),
    row({ id: "r2", created_at: "2026-10-14T11:00:00.000Z", lesson_id: "u01.l1", exercise_id: "u01.l1.e03" }),
    row({ id: "r3", created_at: "2026-10-14T10:00:00.000Z", lesson_id: "u02.l1", exercise_id: "u02.l1.e01", exercise_kind: "tapPairs", reason: "audio" }),
    row({ id: "r4", created_at: "2026-10-14T09:00:00.000Z", lesson_id: "u01.l1", exercise_id: "u01.l1.e07", exercise_kind: "listen" }),
    row({ id: "r5", created_at: "2026-10-14T08:00:00.000Z", source: "screen", reason: "stuck", lesson_id: null, exercise_id: null, exercise_kind: null, route: "/profile", verdict: null }),
  ];

  it("groups by lesson then exercise, in order of each group's newest report", () => {
    const g = groupReports(rows);
    expect(g.map((l) => l.lessonId)).toEqual(["u02.l1", "u01.l1", null]);
    expect(g[0]!.groups.map((x) => x.reports.map((r) => r.id))).toEqual([["r1", "r3"]]);
    expect(g[1]!.groups.map((x) => x.exerciseId)).toEqual(["u01.l1.e03", "u01.l1.e07"]);
    expect(g[2]!.groups[0]).toMatchObject({ exerciseId: null, route: "/profile" });
  });

  it("prints readable Markdown with every field a reviewer needs", () => {
    const md = formatMarkdown([
      row({
        id: ID_1,
        note: "התשובה שלי\nנכונה `ממש`",
        prompt: "איך אומרים שלום?",
        answer: "مرحبا",
        content_version: "2026-10-10.1",
        verdict: "almost",
      }),
      row({ id: ID_2, source: "screen", reason: "display", lesson_id: null, exercise_id: null, exercise_kind: null, route: "/profile", verdict: null }),
    ]);
    expect(md).toBe(
      [
        "# Unhandled problem reports (2)",
        "",
        "## Lesson u01.l1",
        "",
        "### Exercise u01.l1.e03 (typeAnswer)",
        "",
        `- **marked_wrong** · verdict: almost · 2026-10-14T08:59:00.000Z · android 1.6.0 · content 2026-10-10.1 · id \`u1:${ID_1}\``,
        "  - prompt: איך אומרים שלום?",
        "  - answer: مرحبا",
        "  - note: התשובה שלי נכונה 'ממש'",
        "",
        "## Not in a lesson",
        "",
        "### Screen /profile",
        "",
        `- **display** · 2026-10-14T08:59:00.000Z · android 1.6.0 · id \`u1:${ID_2}\``,
        "",
      ].join("\n"),
    );
  });

  it("says so when there is nothing, and shows when a handled report was handled", () => {
    expect(formatMarkdown([])).toBe("# Unhandled problem reports\n\nNone.\n");
    expect(formatMarkdown([row({ handled_at: "2026-10-15T00:00:00.000Z" })], { all: true })).toContain("  - handled: 2026-10-15T00:00:00.000Z");
    expect(formatMarkdown([row()], { all: true }).startsWith("# Problem reports (1)")).toBe(true);
  });
});
