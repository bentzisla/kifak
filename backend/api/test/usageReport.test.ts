import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { formatUsage, kindRowsSql, lessonRowsSql, median, sinceDay, summarize, totalsSql, type UsageKindRow, type UsageLessonRow, type UsageTotalsRow } from "../scripts/usageLib.mjs";

// scripts/usage.mjs is the CLI (it spawns wrangler); the SQL and the arithmetic are in scripts/usageLib.mjs and are tested
// here against a real D1. Its own far-away period (2032), so rows of other tests are outside it.

const insert = (id: string, day: string, lessons: unknown[], kinds: unknown[], lessonsDone: number, reviews: number, goalMet: boolean) =>
  env.DB.prepare(
    "INSERT INTO usage_days (analytics_id, day, received_on, app_version, platform, content_schema_version, lessons_done, reviews, goal_met, lessons, kinds) VALUES (?, ?, ?, '1.10.65', 'android', 6, ?, ?, ?, ?, ?)",
  )
    .bind(id, day, day, lessonsDone, reviews, goalMet ? 1 : 0, JSON.stringify(lessons), JSON.stringify(kinds))
    .run();

describe("usage report", () => {
  it("sinceDay counts back from now and refuses anything but 1 to 180 whole days", () => {
    expect(sinceDay(new Date("2032-03-31T10:00:00.000Z"), 30)).toBe("2032-03-01");
    for (const bad of [0, 181, 1.5, Number.NaN]) expect(() => sinceDay(new Date(), bad)).toThrow();
    expect(() => lessonRowsSql("2032-03-01' OR 1=1 --")).toThrow();
    expect(() => kindRowsSql("x")).toThrow();
    expect(() => totalsSql("")).toThrow();
  });

  it("median", () => {
    expect(median([])).toBeUndefined();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it("reads the stored days and reports lessons, kinds and totals", async () => {
    const a = "a".repeat(32);
    const b = "b".repeat(32);
    await insert(a, "2032-03-10",
      [{ lessonId: "u03.l2", completed: true, activeSeconds: 240, firstTryShare: 0.9 }, { lessonId: "u03.l10", completed: false, leftAt: 4, activeSeconds: 50 }],
      [{ kind: "tile_build", count: 10, medianSeconds: 8, skipped: 0 }, { kind: "speak", count: 0, skipped: 2 }], 1, 1, true);
    await insert(a, "2032-03-11",
      [{ lessonId: "u03.l2", completed: true, activeSeconds: 360, firstTryShare: 0.7 }, { lessonId: "u03.l10", completed: false, leftAt: 4 }, { lessonId: "u03.l10", completed: false, leftAt: 7 }],
      [{ kind: "tile_build", count: 2, medianSeconds: 20, skipped: 0 }], 1, 0, false);
    await insert(b, "2032-03-11", [{ lessonId: "u03.l2", completed: true, firstTryShare: 0.8 }, { lessonId: "u03.l10", completed: true, activeSeconds: 600, firstTryShare: 1 }], [], 2, 0, true);
    await insert(b, "2032-02-01", [{ lessonId: "u01.l1", completed: true, activeSeconds: 9999 }], [], 1, 0, true); // before the period

    const since = "2032-03-01";
    const lessonRows = (await env.DB.prepare(lessonRowsSql(since)).all<UsageLessonRow>()).results.filter((r) => String(r.lesson_id).startsWith("u03."));
    const kindRows = (await env.DB.prepare(kindRowsSql(since)).all<UsageKindRow>()).results;
    const totals = (await env.DB.prepare(totalsSql(since)).first<UsageTotalsRow>()) ?? undefined;
    const summary = summarize({ lessonRows, kindRows, totals });

    expect(summary.totals).toEqual({
      installs: 2,
      activeDays: 3,
      lessonsDone: 4,
      reviews: 1,
      lessonsPerActiveDay: 4 / 3,
      goalDayShare: 2 / 3,
      medianLessonMinutes: 6, // 240, 360, 600 seconds
      timedLessons: 3,
    });
    // Sorted by unit and lesson number: l2 before l10.
    expect(summary.lessons).toEqual([
      { lessonId: "u03.l2", plays: 3, completed: 3, timed: 2, medianMinutes: 5, medianFirstTryShare: 0.8, mostLeftAt: undefined },
      { lessonId: "u03.l10", plays: 4, completed: 1, timed: 1, medianMinutes: 10, medianFirstTryShare: 1, mostLeftAt: { index: 4, times: 2 } },
    ]);
    // tile_build: 10 answers around 8 s and 2 around 20 s, so the weighted median is 8.
    expect(summary.kinds).toEqual([
      { kind: "speak", answers: 0, medianSeconds: undefined, skipped: 2 },
      { kind: "tile_build", answers: 12, medianSeconds: 8, skipped: 0 },
    ]);

    const text = formatUsage(summary, { since, days: 30 });
    expect(text).toContain("Installs that sent data: 2 (ADR 0029 §5");
    expect(text).toContain("| u03.l10 | 4 | 25% | 10.0 | 100% | exercise 4 (2×) |");
    expect(text).toContain("| speak | 0 | – | 2 |");
    expect(text).not.toContain(a);
  });

  it("says so when there is nothing", () => {
    const empty = summarize({ lessonRows: [], kindRows: [], totals: undefined });
    expect(empty.totals.installs).toBe(0);
    expect(formatUsage(empty, { since: "2032-06-01", days: 7 })).toContain("No lesson plays in this period.");
  });
});
