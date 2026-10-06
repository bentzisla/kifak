#!/usr/bin/env node
// Free-tier quota alert (plan section 9, ADR 0007 section 2): reads today's (UTC) Workers requests and D1 rows
// from Cloudflare's GraphQL Analytics API and fails when any of them is at or above 70% of its daily free limit.
// Run daily by .github/workflows/quota.yml; GitHub emails the repo owner when a scheduled run fails, and that is the alert.
//
//   CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node scripts/quota-check.mjs
//
// The token needs "Account Analytics: Read" (besides the Workers and D1 edit permissions the deploy job uses).
// Exit codes: 0 all below the threshold, 1 at least one metric at or above it, 2 the check itself failed
// (missing configuration, network, HTTP error, GraphQL error). The token is never printed.
import { appendFileSync } from "node:fs";
import { buildQuery, evaluateUsage, utcDayWindow, ALERT_THRESHOLD } from "./quota.mjs";

const GRAPHQL_URL = "https://api.cloudflare.com/client/v4/graphql";

function fail(message) {
  console.error(`quota-check: ${message}`);
  process.exit(2);
}

const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
if (!token) fail("CLOUDFLARE_API_TOKEN is not set.");
if (!accountId) fail("CLOUDFLARE_ACCOUNT_ID is not set.");

const now = new Date();
const window = utcDayWindow(now);
let query;
try {
  query = buildQuery(accountId, window);
} catch (e) {
  fail(e instanceof Error ? e.message : "bad configuration");
}

let body;
try {
  const res = await fetch(GRAPHQL_URL, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ query }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  try {
    body = JSON.parse(text);
  } catch {
    fail(`Cloudflare answered HTTP ${res.status} with a body that is not JSON.`);
  }
  // A 4xx/5xx carries `errors` in the usual envelope; evaluateUsage turns them into a message. Anything else is reported by status.
  if (!res.ok && !(Array.isArray(body?.errors) && body.errors.length > 0)) fail(`Cloudflare answered HTTP ${res.status}.`);
} catch (e) {
  fail(`the request to Cloudflare failed (${e instanceof Error ? e.name : "unknown error"}).`);
}

const result = evaluateUsage(body);
if (!result.ok) fail(result.error);

console.log(`Cloudflare free-tier usage for ${window.day} (UTC), checked ${now.toISOString()}:`);
for (const line of result.lines) console.log(`  ${line}`);

if (process.env.GITHUB_STEP_SUMMARY) {
  const rows = result.metrics.map((m) => `| ${m.label} | ${m.used.toLocaleString("en-US")} | ${m.limit.toLocaleString("en-US")} | ${m.percent}${m.alert ? " **ALERT**" : ""} |`);
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### Cloudflare free-tier usage, ${window.day} (UTC)\n\n| Metric | Used | Daily limit | Share |\n|---|---:|---:|---:|\n${rows.join("\n")}\n`,
  );
}

if (result.alert) {
  console.error(`quota-check: at or above ${Math.round(ALERT_THRESHOLD * 100)}% of a daily free limit.`);
  process.exit(1);
}
