// The pure part of the free-tier quota check (scripts/quota-check.mjs does the network call and the exit code).
// No imports, no I/O, so it runs in Node (the GitHub Actions job) and in the Worker test pool alike; its types are in quota.d.mts.
//
// The names below come from Cloudflare's GraphQL Analytics API:
// - D1: `d1AnalyticsAdaptiveGroups` with `sum { rowsRead rowsWritten }`, `dimensions { datetimeHour }` and the filter
//   fields `datetimeHour_geq` / `datetimeHour_leq` are exactly what `wrangler d1 info` sends (node_modules/wrangler).
// - Workers: `workersInvocationsAdaptive` with `sum { requests }`, `dimensions { scriptName }` and the filter fields
//   `datetime_geq` / `datetime_leq`, from "Querying Workers metrics with GraphQL" (not checked against the live docs from
//   the sandbox that wrote this; if the job answers "unknown field", that is the place to look).

/** The free plan's daily limits (ADR 0007 §2): Workers requests, D1 rows read, D1 rows written. */
export const FREE_DAILY_LIMITS = Object.freeze({ requests: 100_000, rowsRead: 5_000_000, rowsWritten: 100_000 });

/** Alert (fail the job) when any metric has used at least this share of its daily limit. */
export const ALERT_THRESHOLD = 0.7;

const LABELS = { requests: "Workers requests", rowsRead: "D1 rows read", rowsWritten: "D1 rows written" };
const KEYS = ["requests", "rowsRead", "rowsWritten"];

/** The current UTC day (the free limits reset at 00:00 UTC): its date and the window from its start to `now`. */
export function utcDayWindow(now) {
  const day = now.toISOString().slice(0, 10);
  return { day, start: `${day}T00:00:00.000Z`, end: now.toISOString() };
}

/**
 * One query for the account: the Workers requests and D1 rows of the window. The values are put into the query text
 * (they are an account tag, which is checked to be 32 hex characters, and two ISO timestamps we made), so no variable
 * types have to be guessed.
 */
export function buildQuery(accountId, window) {
  if (!/^[0-9a-f]{32}$/i.test(accountId)) throw new Error("CLOUDFLARE_ACCOUNT_ID must be the 32-character account id.");
  const { start, end } = window;
  return `query QuotaCheck {
  viewer {
    accounts(filter: { accountTag: "${accountId}" }) {
      workers: workersInvocationsAdaptive(limit: 10000, filter: { datetime_geq: "${start}", datetime_leq: "${end}" }) {
        sum { requests }
        dimensions { scriptName }
      }
      d1: d1AnalyticsAdaptiveGroups(limit: 10000, filter: { datetimeHour_geq: "${start}", datetimeHour_leq: "${end}" }) {
        sum { rowsRead rowsWritten }
        dimensions { datetimeHour }
      }
    }
  }
}`;
}

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** Adds up `sum[field]` over the rows of a dataset; a missing field counts as 0, a non-number is an error. */
function total(rows, field) {
  let sum = 0;
  for (const row of rows) {
    const value = isObject(row) && isObject(row.sum) ? row.sum[field] : undefined;
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw new Error(`unexpected ${field} value in the response`);
    sum += value;
  }
  return sum;
}

const fmt = (n) => n.toLocaleString("en-US");
const pct = (ratio) => `${(Math.round(ratio * 1000) / 10).toFixed(1)}%`;

/**
 * Reads the account's usage out of a GraphQL response and compares it with the limits.
 *
 * Returns `{ ok: true, alert, metrics, lines }`: one metric per limit (`key`, `label`, `used`, `limit`, `ratio`,
 * `percent`, `alert`), `alert` true when any metric has `used / limit >= threshold`, and one summary line per metric.
 * Returns `{ ok: false, error }` when the response cannot be trusted: HTTP-level garbage, GraphQL `errors`, no account
 * (wrong id, or a token without Account Analytics: Read), or a dataset that is missing. No data rows at all is not an
 * error: nothing happened today, so the usage is 0.
 */
export function evaluateUsage(response, limits = FREE_DAILY_LIMITS, threshold = ALERT_THRESHOLD) {
  if (!isObject(response)) return { ok: false, error: "the response is not a JSON object" };
  if (Array.isArray(response.errors) && response.errors.length > 0) {
    const messages = response.errors.map((e) => (isObject(e) && typeof e.message === "string" ? e.message : "unknown error"));
    return { ok: false, error: `GraphQL errors: ${messages.slice(0, 3).join("; ").slice(0, 300)}` };
  }
  const accounts = isObject(response.data) && isObject(response.data.viewer) ? response.data.viewer.accounts : undefined;
  const account = Array.isArray(accounts) ? accounts[0] : undefined;
  if (!isObject(account)) {
    return { ok: false, error: "no account in the response (check CLOUDFLARE_ACCOUNT_ID and that the token has Account Analytics: Read)" };
  }
  if (!Array.isArray(account.workers) || !Array.isArray(account.d1)) {
    return { ok: false, error: "the response has no Workers or D1 dataset" };
  }

  let used;
  try {
    used = {
      requests: total(account.workers, "requests"),
      rowsRead: total(account.d1, "rowsRead"),
      rowsWritten: total(account.d1, "rowsWritten"),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "unreadable response" };
  }

  const metrics = KEYS.map((key) => {
    const limit = limits[key];
    const ratio = used[key] / limit;
    return { key, label: LABELS[key], used: used[key], limit, ratio, percent: pct(ratio), alert: ratio >= threshold };
  });
  const alert = metrics.some((m) => m.alert);
  const lines = metrics.map(
    (m) => `${m.label}: ${fmt(m.used)} / ${fmt(m.limit)} (${m.percent})${m.alert ? ` ALERT: at or above ${Math.round(threshold * 100)}% of the daily free limit` : ""}`,
  );
  return { ok: true, alert, metrics, lines };
}
