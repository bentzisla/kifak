// Types of quota.mjs (the test project type-checks its imports; the script itself stays plain JavaScript for Node).

export type QuotaLimits = { requests: number; rowsRead: number; rowsWritten: number };
export type QuotaKey = keyof QuotaLimits;

export type QuotaMetric = {
  key: QuotaKey;
  label: string;
  used: number;
  limit: number;
  /** used / limit, 0.7 = 70%. */
  ratio: number;
  /** e.g. "72.0%". */
  percent: string;
  alert: boolean;
};

export type UsageEvaluation = { ok: true; alert: boolean; metrics: QuotaMetric[]; lines: string[] } | { ok: false; error: string };

export const FREE_DAILY_LIMITS: Readonly<QuotaLimits>;
export const ALERT_THRESHOLD: number;

export function utcDayWindow(now: Date): { day: string; start: string; end: string };
export function buildQuery(accountId: string, window: { start: string; end: string }): string;
export function evaluateUsage(response: unknown, limits?: QuotaLimits, threshold?: number): UsageEvaluation;
