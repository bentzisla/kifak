#!/usr/bin/env node
// Prints what the anonymous usage batches say about the course (ADR 0029 §5): the median active time of a lesson, per
// lesson how often it is played to the end and where it is left, per exercise kind how long an answer takes and how
// often it is skipped, and lessons per active day. There is no read endpoint: this runs `wrangler d1 execute` with the
// owner's own Cloudflare login (`wrangler login`), so only the owner can read the table.
//
//   pnpm --filter @app/api usage [--days N] [--json] [--local]
//
// `--days N`: the last N days (1 to 180, default 180: the Worker deletes older rows). `--json`: the numbers as JSON instead
// of Markdown. `--local`: the local D1 of `wrangler dev` / `pnpm db:migrate:local` instead of the remote one. The SQL and
// the arithmetic are in usageLib.mjs. Exit codes: 0 ok, 1 wrong usage or a failure.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { databaseNameFrom, parseWranglerResult } from "./reportsLib.mjs";
import { formatUsage, kindRowsSql, lessonRowsSql, sinceDay, summarize, totalsSql } from "./usageLib.mjs";

const apiDir = fileURLToPath(new URL("..", import.meta.url));
const wranglerBin = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));

function fail(message) {
  console.error(`usage: ${message}`);
  process.exit(1);
}

/** Runs one SQL statement through wrangler (no shell: the SQL is one argument) and returns its rows. */
function rows(sql, local) {
  const database = databaseNameFrom(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
  const args = [wranglerBin, "d1", "execute", database, local ? "--local" : "--remote", "--json", "--command", sql];
  const run = spawnSync(process.execPath, args, { cwd: apiDir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  if (run.error) fail(`could not run wrangler: ${run.error.message}`);
  if (run.status !== 0) fail(`wrangler failed (exit ${run.status}):\n${(run.stderr || run.stdout || "").trim()}`);
  try {
    return parseWranglerResult(run.stdout).rows;
  } catch (e) {
    return fail(`${e instanceof Error ? e.message : "bad answer"}:\n${(run.stdout || run.stderr || "").trim().slice(0, 2000)}`);
  }
}

const argv = process.argv.slice(2);
let days = 180;
let json = false;
let local = false;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--json") json = true;
  else if (a === "--local") local = true;
  else if (a === "--days") days = Number(argv[++i]);
  else fail(`unknown argument ${JSON.stringify(a)}\nUsage: usage [--days N] [--json] [--local]`);
}

let since;
try {
  since = sinceDay(new Date(), days);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
const summary = summarize({ lessonRows: rows(lessonRowsSql(since), local), kindRows: rows(kindRowsSql(since), local), totals: rows(totalsSql(since), local)[0] });
console.log(json ? JSON.stringify({ since, days, ...summary }, null, 2) : formatUsage(summary, { since, days }));
