// Types of usageLib.mjs (the test project type-checks its imports; the script itself stays plain JavaScript for Node).

export type UsageLessonRow = { lesson_id: unknown; completed: unknown; left_at: unknown; active_seconds: unknown; first_try_share: unknown };
export type UsageKindRow = { kind: unknown; count: unknown; median_seconds: unknown; skipped: unknown };
export type UsageTotalsRow = { active_days?: unknown; installs?: unknown; lessons_done?: unknown; reviews?: unknown; goal_days?: unknown };

export type UsageSummary = {
  totals: {
    installs: number;
    activeDays: number;
    lessonsDone: number;
    reviews: number;
    lessonsPerActiveDay: number | undefined;
    goalDayShare: number | undefined;
    medianLessonMinutes: number | undefined;
    timedLessons: number;
  };
  lessons: {
    lessonId: string;
    plays: number;
    completed: number;
    timed: number;
    medianMinutes: number | undefined;
    medianFirstTryShare: number | undefined;
    mostLeftAt: { index: number; times: number } | undefined;
  }[];
  kinds: { kind: string; answers: number; medianSeconds: number | undefined; skipped: number }[];
};

export function sinceDay(now: Date, days: number): string;
export function lessonRowsSql(since: string): string;
export function kindRowsSql(since: string): string;
export function totalsSql(since: string): string;
export function median(values: number[]): number | undefined;
export function summarize(rows: { lessonRows: UsageLessonRow[]; kindRows: UsageKindRow[]; totals: UsageTotalsRow | undefined }): UsageSummary;
export function formatUsage(summary: UsageSummary, opts: { since: string; days: number }): string;
