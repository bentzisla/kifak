import { safeName, type ReportShots } from './shotsTypes';

/**
 * Web: the screenshots of queued reports live in memory only (the brief allows it: a reload or a closed tab loses the
 * screenshot, never the report, which is in localStorage and goes out without it). Also what TypeScript and the node
 * tests see (`shots.ts`).
 */
export function createMemoryReportShots(): ReportShots & { size(): number } {
  const kept = new Map<string, string>();
  const key = (userId: string, reportId: string) => `${safeName(userId)}/${safeName(reportId)}`;
  return {
    size: () => kept.size,
    async save(userId, reportId, base64) {
      kept.set(key(userId, reportId), base64);
      return true;
    },
    async load(userId, reportId) {
      return kept.get(key(userId, reportId)) ?? null;
    },
    async remove(userId, reportIds) {
      for (const id of reportIds) kept.delete(key(userId, id));
    },
    async prune(userId, keep) {
      const prefix = `${safeName(userId)}/`;
      const wanted = new Set([...keep].map((id) => key(userId, id)));
      for (const k of [...kept.keys()]) if (k.startsWith(prefix) && !wanted.has(k)) kept.delete(k);
    },
  };
}

export const reportShots: ReportShots = createMemoryReportShots();
