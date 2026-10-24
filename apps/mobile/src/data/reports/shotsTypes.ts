/**
 * Where the queue keeps the screenshot of a queued problem report (ADR 0011 §4a) until it is sent: one JPEG (as base64)
 * per report id, per account. Kept out of the kv value on purpose (a screenshot is about 100 to 250 KB; the web's
 * localStorage holds 5 MB in all). Every method catches: a storage error only costs the screenshot, never the report.
 */
export interface ReportShots {
  /** Keeps `base64` for the report `reportId` of `userId`; false when it could not be kept. */
  save(userId: string, reportId: string, base64: string): Promise<boolean>;
  /** The kept screenshot, or null (none, or it is gone). */
  load(userId: string, reportId: string): Promise<string | null>;
  remove(userId: string, reportIds: readonly string[]): Promise<void>;
  /** Deletes every screenshot of `userId` whose report id is not in `keep` (orphans after a crash; all of them on sign-out). */
  prune(userId: string, keep: ReadonlySet<string>): Promise<void>;
}

/** Keeps nothing: a queue without a screenshot store (tests, or a platform where none works) sends reports without one. */
export const noReportShots: ReportShots = {
  save: async () => false,
  load: async () => null,
  remove: async () => {},
  prune: async () => {},
};

/** A user id or report id as a file or key name: anything outside `A-Za-z0-9_-` becomes `_` (ids are UUIDs already). */
export const safeName = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || '_';
