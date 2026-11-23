import type { Env } from "../env";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A usage day is deleted this many days after the day it describes (ADR 0029 §3). */
export const USAGE_KEEP_DAYS = 180;

/**
 * Folds the usage days older than USAGE_KEEP_DAYS into the monthly totals (which have no analytics id) and deletes
 * them, for everybody. Run daily by the Cron Trigger. The three statements are one D1 batch, so a failure leaves the
 * rows neither counted twice nor deleted uncounted. The strict `<` keeps a day exactly at the limit. What does not
 * survive: the per-kind numbers (a median cannot be summed) and which install played what. Returns how many rows were deleted.
 */
export async function sweepUsage(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - USAGE_KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
  const completed = "json_extract(l.value, '$.completed')";
  const seconds = "json_extract(l.value, '$.activeSeconds')";
  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO usage_lesson_months (month, lesson_id, plays, completions, timed_completions, active_seconds)
       SELECT substr(d.day, 1, 7), json_extract(l.value, '$.lessonId'), COUNT(*),
              SUM(CASE WHEN ${completed} THEN 1 ELSE 0 END),
              SUM(CASE WHEN ${completed} AND ${seconds} IS NOT NULL THEN 1 ELSE 0 END),
              SUM(CASE WHEN ${completed} AND ${seconds} IS NOT NULL THEN ${seconds} ELSE 0 END)
       FROM usage_days d, json_each(d.lessons) l
       WHERE d.day < ?1
       GROUP BY 1, 2
       ON CONFLICT (month, lesson_id) DO UPDATE SET
         plays = plays + excluded.plays,
         completions = completions + excluded.completions,
         timed_completions = timed_completions + excluded.timed_completions,
         active_seconds = active_seconds + excluded.active_seconds`,
    ).bind(cutoff),
    env.DB.prepare(
      `INSERT INTO usage_months (month, active_days, lessons_done, reviews, goal_days)
       SELECT substr(day, 1, 7), COUNT(*), SUM(lessons_done), SUM(reviews), SUM(goal_met)
       FROM usage_days
       WHERE day < ?1
       GROUP BY 1
       ON CONFLICT (month) DO UPDATE SET
         active_days = active_days + excluded.active_days,
         lessons_done = lessons_done + excluded.lessons_done,
         reviews = reviews + excluded.reviews,
         goal_days = goal_days + excluded.goal_days`,
    ).bind(cutoff),
    env.DB.prepare("DELETE FROM usage_days WHERE day < ?1").bind(cutoff),
  ]);
  return results[2]?.meta.changes ?? 0;
}
