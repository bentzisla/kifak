// The SQL and the arithmetic of scripts/usage.mjs (ADR 0029 §5), kept apart so that test/usageReport.test.ts can run them
// against the real schema. No value from outside enters a statement except `since`, which is checked to be a date.

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The UTC date `days` days before `now`: the report reads usage days from it on. */
export function sinceDay(now, days) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new Error("now must be a valid Date");
  if (!Number.isInteger(days) || days < 1 || days > 180) throw new Error("days must be a whole number from 1 to 180");
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function checked(since) {
  if (typeof since !== "string" || !DAY.test(since)) throw new Error("since must be YYYY-MM-DD");
  return since;
}

/** One row per lesson play since `since`. */
export function lessonRowsSql(since) {
  return `SELECT json_extract(l.value, '$.lessonId') AS lesson_id, json_extract(l.value, '$.completed') AS completed, json_extract(l.value, '$.leftAt') AS left_at, json_extract(l.value, '$.activeSeconds') AS active_seconds, json_extract(l.value, '$.firstTryShare') AS first_try_share FROM usage_days d, json_each(d.lessons) l WHERE d.day >= '${checked(since)}'`;
}

/** One row per (install, day, kind) since `since`. */
export function kindRowsSql(since) {
  return `SELECT json_extract(k.value, '$.kind') AS kind, json_extract(k.value, '$.count') AS count, json_extract(k.value, '$.medianSeconds') AS median_seconds, json_extract(k.value, '$.skipped') AS skipped FROM usage_days d, json_each(d.kinds) k WHERE d.day >= '${checked(since)}'`;
}

/** One row: the day totals since `since`. */
export function totalsSql(since) {
  return `SELECT COUNT(*) AS active_days, COUNT(DISTINCT analytics_id) AS installs, COALESCE(SUM(lessons_done), 0) AS lessons_done, COALESCE(SUM(reviews), 0) AS reviews, COALESCE(SUM(goal_met), 0) AS goal_days FROM usage_days WHERE day >= '${checked(since)}'`;
}

export function median(values) {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** The median of per-day medians, each weighted by how many answers it stands for. */
function weightedMedian(pairs) {
  const sorted = pairs.filter((p) => p.weight > 0 && Number.isFinite(p.value)).sort((a, b) => a.value - b.value);
  const total = sorted.reduce((n, p) => n + p.weight, 0);
  if (total === 0) return undefined;
  let seen = 0;
  for (const p of sorted) {
    seen += p.weight;
    if (seen >= total / 2) return p.value;
  }
  return sorted[sorted.length - 1].value;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** A lesson id as a sortable key: unit number, then the rest (`u03.l10` after `u03.l2`). */
const lessonKey = (id) => id.replace(/\d+/g, (n) => n.padStart(4, "0"));

/**
 * The report's numbers from the three queries' rows:
 *  - lessons: per lesson, plays, how many were played to the end, the median active minutes of those (timed ones only),
 *    the median first-try share, and the exercise index where it was left most often;
 *  - kinds: per exercise kind, timed answers, their median seconds (a median of daily medians, weighted), and how many were skipped;
 *  - totals: installs, active days, lessons per active day, reviews, the share of days the goal was met.
 */
export function summarize({ lessonRows, kindRows, totals }) {
  const byLesson = new Map();
  for (const r of lessonRows) {
    if (typeof r.lesson_id !== "string") continue;
    const l = byLesson.get(r.lesson_id) ?? { lessonId: r.lesson_id, plays: 0, completed: 0, seconds: [], shares: [], leftAt: new Map() };
    byLesson.set(r.lesson_id, l);
    l.plays += 1;
    if (r.completed) {
      l.completed += 1;
      if (num(r.active_seconds) !== undefined) l.seconds.push(r.active_seconds);
      if (num(r.first_try_share) !== undefined) l.shares.push(r.first_try_share);
    } else if (num(r.left_at) !== undefined) l.leftAt.set(r.left_at, (l.leftAt.get(r.left_at) ?? 0) + 1);
  }
  const lessons = [...byLesson.values()]
    .sort((a, b) => (lessonKey(a.lessonId) < lessonKey(b.lessonId) ? -1 : 1))
    .map((l) => {
      const seconds = median(l.seconds);
      const left = [...l.leftAt.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      return {
        lessonId: l.lessonId,
        plays: l.plays,
        completed: l.completed,
        timed: l.seconds.length,
        medianMinutes: seconds === undefined ? undefined : seconds / 60,
        medianFirstTryShare: median(l.shares),
        mostLeftAt: left ? { index: left[0], times: left[1] } : undefined,
      };
    });

  const byKind = new Map();
  for (const r of kindRows) {
    if (typeof r.kind !== "string") continue;
    const k = byKind.get(r.kind) ?? { kind: r.kind, answers: 0, skipped: 0, medians: [] };
    byKind.set(r.kind, k);
    k.answers += num(r.count) ?? 0;
    k.skipped += num(r.skipped) ?? 0;
    if (num(r.median_seconds) !== undefined) k.medians.push({ value: r.median_seconds, weight: num(r.count) ?? 0 });
  }
  const kinds = [...byKind.values()]
    .sort((a, b) => (a.kind < b.kind ? -1 : 1))
    .map((k) => ({ kind: k.kind, answers: k.answers, medianSeconds: weightedMedian(k.medians), skipped: k.skipped }));

  const t = totals ?? {};
  const activeDays = num(t.active_days) ?? 0;
  const allSeconds = lessonRows.filter((r) => r.completed && num(r.active_seconds) !== undefined).map((r) => r.active_seconds);
  const lessonSeconds = median(allSeconds);
  return {
    totals: {
      installs: num(t.installs) ?? 0,
      activeDays,
      lessonsDone: num(t.lessons_done) ?? 0,
      reviews: num(t.reviews) ?? 0,
      lessonsPerActiveDay: activeDays > 0 ? (num(t.lessons_done) ?? 0) / activeDays : undefined,
      goalDayShare: activeDays > 0 ? (num(t.goal_days) ?? 0) / activeDays : undefined,
      medianLessonMinutes: lessonSeconds === undefined ? undefined : lessonSeconds / 60,
      timedLessons: allSeconds.length,
    },
    lessons,
    kinds,
  };
}

const f1 = (v) => (v === undefined ? "–" : v.toFixed(1));
const pct = (v) => (v === undefined ? "–" : `${Math.round(v * 100)}%`);

/** The report as Markdown. */
export function formatUsage(summary, { since, days }) {
  const t = summary.totals;
  const out = [
    `# Usage, last ${days} days (from ${since})`,
    "",
    `- Installs that sent data: ${t.installs}${t.installs < 20 ? " (ADR 0029 §5: the course's numbers follow these medians only from 20)" : ""}`,
    `- Active days: ${t.activeDays}; lessons per active day: ${f1(t.lessonsPerActiveDay)}; days the goal was met: ${pct(t.goalDayShare)}`,
    `- Lessons played to the end: ${t.lessonsDone}; reviews: ${t.reviews}`,
    `- Median active time of a lesson: ${f1(t.medianLessonMinutes)} min (${t.timedLessons} timed plays)`,
    "",
  ];
  if (summary.lessons.length === 0) return [...out, "No lesson plays in this period."].join("\n");
  out.push("## Lessons", "", "| Lesson | Plays | Played to the end | Median min | Median first try | Left most at |", "|---|---|---|---|---|---|");
  for (const l of summary.lessons) {
    out.push(`| ${l.lessonId} | ${l.plays} | ${pct(l.completed / l.plays)} | ${f1(l.medianMinutes)} | ${pct(l.medianFirstTryShare)} | ${l.mostLeftAt ? `exercise ${l.mostLeftAt.index} (${l.mostLeftAt.times}×)` : "–"} |`);
  }
  out.push("", "## Exercise kinds", "", "| Kind | Timed answers | Median s | Skipped (speaking or listening off) |", "|---|---|---|---|");
  for (const k of summary.kinds) out.push(`| ${k.kind} | ${k.answers} | ${f1(k.medianSeconds)} | ${k.skipped} |`);
  return out.join("\n");
}
