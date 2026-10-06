import { describe, expect, it } from "vitest";
import { ALERT_THRESHOLD, buildQuery, evaluateUsage, FREE_DAILY_LIMITS, utcDayWindow } from "../scripts/quota.mjs";

/** The shape of Cloudflare's answer to the query in scripts/quota.mjs, with the given rows. */
const response = (workers: unknown[], d1: unknown[]) => ({ data: { viewer: { accounts: [{ workers, d1 }] } }, errors: null });
const usage = (requests: number, rowsRead: number, rowsWritten: number) =>
  response([{ sum: { requests }, dimensions: { scriptName: "arabic-api" } }], [{ sum: { rowsRead, rowsWritten }, dimensions: { datetimeHour: "2026-10-14T09:00:00Z" } }]);

function ok(result: ReturnType<typeof evaluateUsage>) {
  if (!result.ok) throw new Error(`expected ok, got: ${result.error}`);
  return result;
}

describe("the limits", () => {
  it("are the free plan's daily limits and a 70% threshold", () => {
    expect(FREE_DAILY_LIMITS).toEqual({ requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000 });
    expect(ALERT_THRESHOLD).toBe(0.7);
  });
});

describe("evaluateUsage", () => {
  it("is quiet below the threshold and prints one line per metric with its percentage", () => {
    const r = ok(evaluateUsage(usage(12_345, 250_000, 6_100)));
    expect(r.alert).toBe(false);
    expect(r.metrics.map((m) => [m.key, m.used, m.limit, m.percent, m.alert])).toEqual([
      ["requests", 12_345, 100_000, "12.3%", false],
      ["rowsRead", 250_000, 5_000_000, "5.0%", false],
      ["rowsWritten", 6_100, 100_000, "6.1%", false],
    ]);
    expect(r.lines).toEqual([
      "Workers requests: 12,345 / 100,000 (12.3%)",
      "D1 rows read: 250,000 / 5,000,000 (5.0%)",
      "D1 rows written: 6,100 / 100,000 (6.1%)",
    ]);
  });

  it("alerts at exactly 70% and above, and not just below", () => {
    expect(ok(evaluateUsage(usage(70_000, 0, 0))).alert).toBe(true);
    expect(ok(evaluateUsage(usage(69_999, 0, 0))).alert).toBe(false);
    expect(ok(evaluateUsage(usage(0, 3_500_000, 0))).alert).toBe(true);
    expect(ok(evaluateUsage(usage(0, 3_499_999, 0))).alert).toBe(false);
    expect(ok(evaluateUsage(usage(0, 0, 70_000))).alert).toBe(true);
    expect(ok(evaluateUsage(usage(0, 0, 69_999))).alert).toBe(false);
    expect(ok(evaluateUsage(usage(250_000, 0, 0))).alert).toBe(true); // over the limit itself
  });

  it("flags only the metric that crossed, and says so in its line", () => {
    const r = ok(evaluateUsage(usage(10_000, 100_000, 82_500)));
    expect(r.alert).toBe(true);
    expect(r.metrics.map((m) => m.alert)).toEqual([false, false, true]);
    expect(r.lines[2]).toBe("D1 rows written: 82,500 / 100,000 (82.5%) ALERT: at or above 70% of the daily free limit");
    expect(r.lines[0]).not.toContain("ALERT");
  });

  it("adds up several rows (several Workers, one row per hour) and ignores missing fields", () => {
    const r = ok(
      evaluateUsage(
        response(
          [{ sum: { requests: 20_000 } }, { sum: { requests: 30_000 } }, { sum: {} }, { dimensions: { scriptName: "x" } }],
          [{ sum: { rowsRead: 1_000_000, rowsWritten: 10_000 } }, { sum: { rowsRead: 2_500_000, rowsWritten: 61_000 } }],
        ),
      ),
    );
    expect(r.metrics.map((m) => m.used)).toEqual([50_000, 3_500_000, 71_000]);
    expect(r.alert).toBe(true);
  });

  it("treats a day with no rows as zero usage, not as an error", () => {
    const r = ok(evaluateUsage(response([], [])));
    expect(r.alert).toBe(false);
    expect(r.metrics.map((m) => m.used)).toEqual([0, 0, 0]);
    expect(r.lines[0]).toBe("Workers requests: 0 / 100,000 (0.0%)");
  });

  it("uses the limits and threshold it is given", () => {
    const limits = { requests: 1_000, rowsRead: 1_000, rowsWritten: 1_000 };
    expect(ok(evaluateUsage(usage(500, 0, 0), limits, 0.5)).alert).toBe(true);
    expect(ok(evaluateUsage(usage(499, 0, 0), limits, 0.5)).alert).toBe(false);
    expect(ok(evaluateUsage(usage(500, 0, 0), limits, 0.9)).lines[0]).toBe("Workers requests: 500 / 1,000 (50.0%)");
  });

  it("reports GraphQL errors, and does not mistake a failed query for zero usage", () => {
    const failed = evaluateUsage({ data: null, errors: [{ message: "authentication error", path: ["viewer"] }, { message: "second" }] });
    expect(failed).toEqual({ ok: false, error: "GraphQL errors: authentication error; second" });
    // A partial answer: one dataset failed, the other has data.
    const partial = evaluateUsage({ data: { viewer: { accounts: [{ workers: null, d1: [] }] } }, errors: [{ message: "unknown field workersInvocationsAdaptive" }] });
    expect(partial.ok).toBe(false);
  });

  it("reports an answer with no account (wrong id or a token without Account Analytics: Read)", () => {
    for (const body of [{ data: { viewer: { accounts: [] } }, errors: null }, { data: { viewer: null } }, { data: null }, {}]) {
      const r = evaluateUsage(body);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toContain("no account");
    }
  });

  it("reports a missing dataset and unreadable numbers", () => {
    expect(evaluateUsage({ data: { viewer: { accounts: [{ workers: [] }] } } }).ok).toBe(false);
    expect(evaluateUsage(response([{ sum: { requests: "12" } }], [])).ok).toBe(false);
    expect(evaluateUsage(response([{ sum: { requests: -1 } }], [])).ok).toBe(false);
    expect(evaluateUsage(response([], [{ sum: { rowsRead: null, rowsWritten: Number.NaN } }])).ok).toBe(false);
  });

  it("reports a response that is not an object", () => {
    for (const body of [null, undefined, "x", 5, []]) expect(evaluateUsage(body).ok, String(body)).toBe(false);
  });

  it("takes a fixture of the real response shape (with the extra fields Cloudflare adds)", () => {
    const real = JSON.parse(`{
      "data": { "viewer": { "accounts": [ {
        "workers": [ { "sum": { "requests": 71234 }, "dimensions": { "scriptName": "arabic-api" } } ],
        "d1": [
          { "sum": { "rowsRead": 120000, "rowsWritten": 4100 }, "dimensions": { "datetimeHour": "2026-10-14T08:00:00Z" } },
          { "sum": { "rowsRead": 90000, "rowsWritten": 2500 }, "dimensions": { "datetimeHour": "2026-10-14T09:00:00Z" } }
        ]
      } ] } },
      "errors": null
    }`);
    const r = ok(evaluateUsage(real));
    expect(r.lines).toEqual([
      "Workers requests: 71,234 / 100,000 (71.2%) ALERT: at or above 70% of the daily free limit",
      "D1 rows read: 210,000 / 5,000,000 (4.2%)",
      "D1 rows written: 6,600 / 100,000 (6.6%)",
    ]);
    expect(r.alert).toBe(true);
  });
});

describe("utcDayWindow and buildQuery", () => {
  const id = "0123456789abcdef0123456789abcdef";

  it("covers the UTC day so far", () => {
    expect(utcDayWindow(new Date("2026-10-14T20:40:12.345Z"))).toEqual({
      day: "2026-10-14",
      start: "2026-10-14T00:00:00.000Z",
      end: "2026-10-14T20:40:12.345Z",
    });
  });

  it("asks for the Workers and D1 datasets of that account and window, with the aliases evaluateUsage reads", () => {
    const q = buildQuery(id, utcDayWindow(new Date("2026-10-14T20:40:00.000Z")));
    expect(q).toContain(`accountTag: "${id}"`);
    expect(q).toContain("workers: workersInvocationsAdaptive(");
    expect(q).toContain("d1: d1AnalyticsAdaptiveGroups(");
    expect(q).toContain("sum { requests }");
    expect(q).toContain("sum { rowsRead rowsWritten }");
    expect(q).toContain('datetime_geq: "2026-10-14T00:00:00.000Z"');
    expect(q).toContain('datetimeHour_leq: "2026-10-14T20:40:00.000Z"');
  });

  it("refuses an account id that is not 32 hex characters, so nothing else can be put into the query", () => {
    const window = utcDayWindow(new Date("2026-10-14T20:40:00.000Z"));
    for (const bad of ["", "abc", `${id}"`, `${id.slice(1)}"}) { x`, "g".repeat(32), `${id}0`]) {
      expect(() => buildQuery(bad, window), bad).toThrow("32-character");
    }
  });
});
