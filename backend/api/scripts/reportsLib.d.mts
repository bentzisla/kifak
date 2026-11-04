// Types of reportsLib.mjs (the test project type-checks its imports; the script itself stays plain JavaScript for Node).

export type ReportRow = {
  id: string;
  user_id: string;
  source: string;
  reason: string;
  note: string | null;
  reported_at: string;
  app_version: string;
  platform: string;
  content_version: string | null;
  route: string | null;
  lesson_id: string | null;
  exercise_id: string | null;
  exercise_kind: string | null;
  prompt: string | null;
  answer: string | null;
  verdict: string | null;
  created_at: string;
  handled_at: string | null;
  /** 1 when the report has a screenshot (ADR 0011 §4a); selected by `listSql`. */
  has_screenshot?: number;
  /** Set by `reports list --shots <dir>`: where the screenshot was saved. */
  screenshot_file?: string;
};

export type ScreenshotRow = { bytes: number; hex: string };

export type ReportGroup = { exerciseId: string | null; exerciseKind: string | null; route: string | null; reports: ReportRow[] };
export type LessonGroup = { lessonId: string | null; groups: ReportGroup[] };

export const DEFAULT_LIMIT: number;
export const COLUMNS: readonly string[];
export const REPORT_ID_PATTERN: RegExp;

export function isReportId(value: unknown): value is string;
export function databaseNameFrom(configText: string): string;
export function listSql(options?: { all?: boolean; limit?: number }): string;
export const USER_ID_PATTERN: RegExp;
export function parseReportRef(value: unknown): { userId: string; id: string } | null;
export function handleSql(refs: readonly string[], now: Date): string;
export function handledAmongSql(refs: readonly string[]): string;
export function screenshotSql(ref: string): string;
export function screenshotBytes(row: unknown): Uint8Array;
export function screenshotFileName(ref: string): string;
export function parseWranglerResult(stdout: string): { rows: ReportRow[]; changes: number };
export function groupReports(rows: readonly ReportRow[]): LessonGroup[];
export function formatMarkdown(rows: readonly ReportRow[], options?: { all?: boolean }): string;
export type AlertRow = { key: string; first_at: string; last_at: string; count: number };
export const ALERTS_SQL: string;
export const CLEAR_ALERTS_SQL: string;
export function formatAlerts(rows: AlertRow[]): string;
