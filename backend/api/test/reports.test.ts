import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import {
  ALERTS_SQL,
  CLEAR_ALERTS_SQL,
  COLUMNS,
  databaseNameFrom,
  formatAlerts,
  DEFAULT_LIMIT,
  formatMarkdown,
  groupReports,
  handledAmongSql,
  handleSql,
  isReportId,
  listSql,
  parseReportRef,
  parseWranglerResult,
  screenshotBytes,
  screenshotFileName,
  screenshotSql,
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
    const has = "EXISTS (SELECT 1 FROM problem_report_screenshots s WHERE s.user_id = problem_reports.user_id AND s.report_id = problem_reports.id) AS has_screenshot";
    expect(listSql()).toBe(`SELECT ${COLUMNS.join(", ")}, ${has} FROM problem_reports WHERE handled_at IS NULL ORDER BY created_at DESC LIMIT ${DEFAULT_LIMIT}`);
    expect(listSql({ all: true, limit: 5 })).toBe(`SELECT ${COLUMNS.join(", ")}, ${has} FROM problem_reports ORDER BY created_at DESC LIMIT 5`);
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
    expect(Object.keys(unhandled[0]!)).toEqual([...COLUMNS, "has_screenshot"]);
    expect(unhandled.map((r) => r.has_screenshot)).toEqual([0, 0]);
    // A screenshot of the older one (ADR 0011 §4a) shows as has_screenshot 1, and only on that report.
    await env.DB.prepare("INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg) VALUES (?, ?, 4, 'x', x'FFD8FFD9')").bind(user, open[0]).run();
    const withShot = (await env.DB.prepare(listSql()).all<ReportRow>()).results.filter((r) => r.user_id === user);
    expect(withShot.map((r) => r.has_screenshot)).toEqual([0, 1]);
    expect(formatMarkdown(withShot)).toContain(`  - screenshot: yes (\`reports shot ${user}:${open[0]}\`)`);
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

describe("screenshotSql, screenshotBytes and screenshotFileName", () => {
  it("select one report's screenshot by user_id:id as hex, with the same reference check", () => {
    expect(screenshotSql(`u1:${ID_1}`)).toBe(`SELECT bytes, hex(jpeg) AS hex FROM problem_report_screenshots WHERE user_id = 'u1' AND report_id = '${ID_1}'`);
    for (const bad of [ID_1, `u1:${ID_1}' OR '1'='1`, `u1' OR '1'='1:${ID_1}`, ""]) {
      expect(() => screenshotSql(bad), bad).toThrow(/not a report/);
      expect(() => screenshotFileName(bad), bad).toThrow(/not a report/);
    }
    expect(screenshotFileName(`u1:${ID_1}`)).toBe(`u1_${ID_1}.jpg`);
  });

  it("round-trip a JPEG through D1 byte for byte", async () => {
    const user = unique("shot-user");
    const id = uuidv7(Date.parse("2026-10-14T09:00:00Z"));
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(user).run();
    await env.DB.prepare(
      "INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at) VALUES (?, ?, 'screen', 'display', 'x', '1', 'web', 'x')",
    ).bind(user, id).run();
    const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9]);
    await env.DB.prepare("INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg) VALUES (?, ?, ?, 'x', ?)").bind(user, id, image.byteLength, image.buffer).run();
    const rows = (await env.DB.prepare(screenshotSql(`${user}:${id}`)).all()).results;
    expect(rows).toHaveLength(1);
    expect([...screenshotBytes(rows[0])]).toEqual([...image]);
    expect((await env.DB.prepare(screenshotSql(`${user}:${ID_2}`)).all()).results).toEqual([]);
  });

  it("refuse a row that is not a whole JPEG of the stated length", () => {
    expect([...screenshotBytes({ bytes: 4, hex: "ffd8ffd9" })]).toEqual([0xff, 0xd8, 0xff, 0xd9]);
    for (const bad of [{ bytes: 4, hex: "89504e47" }, { bytes: 5, hex: "FFD8FFD9" }, { bytes: 2, hex: "FFD" }, { bytes: 4, hex: "FFD8FFZZ" }, { hex: 1 }, null]) {
      expect(() => screenshotBytes(bad), JSON.stringify(bad)).toThrow();
    }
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

describe("sign-in alerts", () => {
  it("lists the rows latest first, then clears them", async () => {
    await env.DB.prepare("DELETE FROM sign_in_alerts").run();
    await env.DB.prepare("INSERT INTO sign_in_alerts (key, first_at, last_at, count) VALUES ('a', '2026-11-01', '2026-11-01', 1), ('b', '2026-11-02', '2026-11-03', 4)").run();
    expect((await env.DB.prepare(ALERTS_SQL).all()).results.map((r) => r["key"])).toEqual(["b", "a"]);
    await env.DB.prepare(CLEAR_ALERTS_SQL).run();
    expect((await env.DB.prepare(ALERTS_SQL).all()).results).toEqual([]);
  });

  it("formats them with the fix, or says there are none", () => {
    expect(formatAlerts([])).toBe("No sign-in alerts.\n");
    const md = formatAlerts([{ key: "auth_client_unknown azp 1-x.apps.googleusercontent.com", first_at: "f", last_at: "l", count: 3 }]);
    expect(md).toContain("| auth_client_unknown azp 1-x.apps.googleusercontent.com | f | l | 3 |");
    expect(md).toContain("GOOGLE_CLIENT_IDS");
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

  it("shows a saved screenshot's path, or how to fetch one", () => {
    expect(formatMarkdown([row({ has_screenshot: 1, screenshot_file: "C:/tmp/shots/u1_r.jpg" })])).toContain("  - screenshot: C:/tmp/shots/u1_r.jpg");
    expect(formatMarkdown([row({ has_screenshot: 1 })])).toContain(`  - screenshot: yes (\`reports shot u1:${ID_1}\`)`);
    expect(formatMarkdown([row({ has_screenshot: 0 })])).not.toContain("screenshot");
  });

  it("says so when there is nothing, and shows when a handled report was handled", () => {
    expect(formatMarkdown([])).toBe("# Unhandled problem reports\n\nNone.\n");
    expect(formatMarkdown([row({ handled_at: "2026-10-15T00:00:00.000Z" })], { all: true })).toContain("  - handled: 2026-10-15T00:00:00.000Z");
    expect(formatMarkdown([row()], { all: true }).startsWith("# Problem reports (1)")).toBe(true);
  });
});
